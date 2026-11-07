/**
 * Truffle : compilation, tests et deploiement de LotTraceability sur Ganache.
 * Ganache se lance avec `npm run ganache` (comptes deterministes, chainId 1337).
 */
module.exports = {
  networks: {
    development: {
      host: '127.0.0.1',
      port: 8545,
      network_id: 1337,
    },
  },
  compilers: {
    solc: {
      version: '0.8.21',
      settings: {
        optimizer: { enabled: true, runs: 200 },
        // Ganache 7 ne connait pas l'opcode PUSH0 (Shanghai) : on cible Paris.
        evmVersion: 'paris',
      },
    },
  },
};
