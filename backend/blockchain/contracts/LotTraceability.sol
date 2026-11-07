// SPDX-License-Identifier: MIT
pragma solidity 0.8.21;

/**
 * RestoStock Trace : suivi d'un lot alimentaire du fournisseur au restaurant.
 *
 * La blockchain ne garde que ce qui doit etre infalsifiable : l'identifiant du
 * lot, les adresses des acteurs, les empreintes (SHA-256) des documents et les
 * etapes. Les details du lot et les documents eux-memes restent dans MongoDB.
 *
 * Etats successifs : Registered (enregistre) -> Shipped (expedie) -> Received (recu).
 */
contract LotTraceability {
    enum Status { None, Registered, Shipped, Received }

    struct Lot {
        address supplier;
        address restaurant;
        Status status;
        uint64 registeredAt;
        uint64 shippedAt;
        uint64 receivedAt;
    }

    uint256 public constant MAX_REGISTRATION_DOCUMENTS = 10;

    /// Compte qui a deploye le contrat : lui seul autorise les fournisseurs.
    address public immutable admin;
    mapping(address => bool) public authorizedSuppliers;

    mapping(bytes32 => Lot) private lots;
    mapping(bytes32 => bytes32[]) private documentHashes;

    event SupplierAuthorizationChanged(address indexed supplier, bool authorized);
    event LotRegistered(bytes32 indexed lotId, address indexed supplier, address indexed restaurant, bytes32[] documentHashes);
    event LotShipped(bytes32 indexed lotId, address indexed supplier, bytes32 documentHash);
    event LotReceived(bytes32 indexed lotId, address indexed restaurant, bytes32 documentHash);

    constructor() {
        admin = msg.sender;
    }

    function setSupplierAuthorization(address supplier, bool authorized) external {
        require(msg.sender == admin, "Reserve a l'administrateur");
        require(supplier != address(0), "Adresse fournisseur invalide");
        authorizedSuppliers[supplier] = authorized;
        emit SupplierAuthorizationChanged(supplier, authorized);
    }

    /// Etape 1 : un fournisseur autorise enregistre le lot pour un restaurant destinataire.
    function registerLot(bytes32 lotId, address restaurant, bytes32[] calldata documents) external {
        require(authorizedSuppliers[msg.sender], "Fournisseur non autorise");
        require(lotId != bytes32(0), "Identifiant de lot invalide");
        require(restaurant != address(0) && restaurant != msg.sender, "Restaurant destinataire invalide");
        require(lots[lotId].status == Status.None, "Lot deja enregistre");
        require(documents.length <= MAX_REGISTRATION_DOCUMENTS, "Trop de documents");

        lots[lotId] = Lot(msg.sender, restaurant, Status.Registered, uint64(block.timestamp), 0, 0);
        for (uint256 i = 0; i < documents.length; i++) {
            require(documents[i] != bytes32(0), "Empreinte de document invalide");
            documentHashes[lotId].push(documents[i]);
        }
        emit LotRegistered(lotId, msg.sender, restaurant, documents);
    }

    /// Etape 2 : seul le fournisseur qui a cree le lot declare son expedition.
    function markShipped(bytes32 lotId, bytes32 documentHash) external {
        Lot storage lot = existing(lotId);
        require(msg.sender == lot.supplier, "Reserve au fournisseur du lot");
        require(lot.status == Status.Registered, "Lot deja expedie");

        lot.status = Status.Shipped;
        lot.shippedAt = uint64(block.timestamp);
        if (documentHash != bytes32(0)) documentHashes[lotId].push(documentHash);
        emit LotShipped(lotId, msg.sender, documentHash);
    }

    /// Etape 3 : seul le restaurant destinataire confirme la reception, apres l'expedition.
    function confirmReceipt(bytes32 lotId, bytes32 documentHash) external {
        Lot storage lot = existing(lotId);
        require(msg.sender == lot.restaurant, "Reserve au restaurant destinataire");
        require(lot.status != Status.Registered, "Lot pas encore expedie");
        require(lot.status == Status.Shipped, "Lot deja recu");

        lot.status = Status.Received;
        lot.receivedAt = uint64(block.timestamp);
        if (documentHash != bytes32(0)) documentHashes[lotId].push(documentHash);
        emit LotReceived(lotId, msg.sender, documentHash);
    }

    /// Lot vide (status None) si l'identifiant est inconnu.
    function getLot(bytes32 lotId) external view returns (Lot memory) {
        return lots[lotId];
    }

    /// Empreintes de tous les documents du lot, dans l'ordre des etapes.
    function getDocuments(bytes32 lotId) external view returns (bytes32[] memory) {
        return documentHashes[lotId];
    }

    function existing(bytes32 lotId) private view returns (Lot storage lot) {
        lot = lots[lotId];
        require(lot.status != Status.None, "Lot inconnu");
    }
}
