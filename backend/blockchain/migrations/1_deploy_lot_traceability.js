const fs = require('node:fs');
const path = require('node:path');
const LotTraceability = artifacts.require('LotTraceability');

/**
 * Deploie le contrat, autorise le ou les fournisseurs de demonstration, puis
 * ecrit trace-deployment.json (adresse, chainId, ABI) dans le backend et dans
 * le frontend voisin : les deux applications le lisent au demarrage des pages.
 *
 * TRACE_SUPPLIERS=0xabc...,0xdef...  : fournisseurs a autoriser.
 * Par defaut sur Ganache : le 2e compte deterministe (accounts[1]).
 */
module.exports = async function (deployer, network, accounts) {
  // Borne basse pour relire les evenements : le bloc courant avant le deploiement.
  const deployBlock = await web3.eth.getBlockNumber();
  await deployer.deploy(LotTraceability);
  const contract = await LotTraceability.deployed();

  const suppliers = (process.env.TRACE_SUPPLIERS ?? (network === 'development' ? accounts[1] : ''))
    .split(',').map(s => s.trim()).filter(Boolean);
  for (const supplier of suppliers) {
    await contract.setSupplierAuthorization(supplier, true);
    console.log(`   Fournisseur autorise : ${supplier}`);
  }

  // `truffle test` rejoue les migrations puis les annule : ne rien ecrire dans ce cas.
  if (process.argv.slice(2).includes('test')) return;
  const deployment = {
    contract: 'LotTraceability',
    address: contract.address,
    chainId: Number(await web3.eth.getChainId()),
    deployBlock: Number(deployBlock),
    admin: accounts[0],
    deployedAt: new Date().toISOString(),
    abi: LotTraceability.abi,
  };
  const targets = [path.resolve(__dirname, '../..'), path.resolve(__dirname, '../../../restostock-frontend')];
  for (const dir of targets) {
    if (!fs.existsSync(path.join(dir, 'package.json'))) continue;
    fs.writeFileSync(path.join(dir, 'trace-deployment.json'), JSON.stringify(deployment, null, 2) + '\n');
    console.log(`   Deploiement ecrit dans ${path.join(dir, 'trace-deployment.json')}`);
  }
};
