export type Entry = { id: string; date: string; label: string; party: string; kind: 'client'|'supplier'|'expense'; amount: number; paid: number; method: 'Espèces'|'Virement'|'Carte (test)'; category: string; reference: string };
export type State = { orders?: import("./commerce").Order[]; entries: Entry[]; opening: number; sales: number; ingredientCost: number; losses: number; audit: {id:string;date:string;message:string}[] };
// Tous les montants sont des millimes entiers (TND, 3 décimales).
export const money = (n:number) => new Intl.NumberFormat('fr-TN',{style:'currency',currency:'TND',minimumFractionDigits:3}).format(n/1000);
export function totals(entries:Entry[], opening=0) {
 const sum=(f:(e:Entry)=>number)=>entries.reduce((s,e)=>s+f(e),0);
 const incoming=sum(e=>e.kind==='client'?e.paid:0), outgoing=sum(e=>e.kind!=='client'?e.paid:0);
 return { incoming,outgoing,receivable:sum(e=>e.kind==='client'?e.amount-e.paid:0),payable:sum(e=>e.kind!=='client'?e.amount-e.paid:0),purchases:sum(e=>e.kind==='supplier'?e.amount:0),expenses:sum(e=>e.kind==='expense'?e.amount:0),cash:opening+sum(e=>e.method==='Espèces'?(e.kind==='client'?e.paid:-e.paid):0) };
}
export function settle(state:State,id:string):State {
 if(state.orders?.some(o=>o.id===id&&o.paymentMethod==='konnect'))throw new Error('Ce paiement doit être confirmé par Konnect.');
 const entry=state.entries.find(e=>e.id===id); if(!entry) throw new Error('Opération introuvable');
 if(entry.paid===entry.amount)return state;
 return {...state,entries:state.entries.map(e=>e.id===id?{...e,paid:e.amount}:e),audit:[{id:crypto.randomUUID(),date:new Date().toISOString(),message:`Règlement enregistré : ${entry.reference} (${money(entry.amount-entry.paid)})`},...state.audit]};
}
export function seed():State {
 const rows: [string,string,Entry['kind'],number,number,Entry['method'],string,number][]=[
 ['Service du midi','Clients comptoir','client',486500,486500,'Espèces','Repas',0],['Commande traiteur','Atelier Nord','client',320000,150000,'Virement','Repas',0],['Légumes de saison','Ferme El Hana','supplier',185000,185000,'Espèces','Matières premières',0],['Produits laitiers','Délice Pro','supplier',276000,0,'Virement','Matières premières',1],['Service du soir','Clients comptoir','client',642000,642000,'Espèces','Repas',1],['Électricité octobre','STEG','expense',148500,148500,'Virement','Énergie',2],['Viandes et volailles','Boucherie Ben Ali','supplier',420000,210000,'Virement','Matières premières',2],['Commandes à emporter','Clients QR','client',378000,378000,'Espèces','Repas',2],['Produits d’entretien','Hygiène Plus','expense',67500,67500,'Espèces','Entretien',3],['Service du midi','Clients comptoir','client',515000,515000,'Espèces','Repas',3],['Pain artisanal','Maison du Pain','supplier',89000,89000,'Espèces','Matières premières',4],['Commandes entreprises','Studio Medina','client',280000,0,'Virement','Repas',4],['Service du soir','Clients comptoir','client',725000,725000,'Espèces','Repas',5],['Maintenance du four','Tech Cuisine','expense',220000,0,'Virement','Maintenance',5],['Service du midi','Clients comptoir','client',438000,438000,'Espèces','Repas',6]];
 const entries=rows.map((r,i)=>{const d=new Date();d.setDate(d.getDate()-r[7]);return {id:`demo-${i}`,date:d.toISOString().slice(0,10),label:r[0],party:r[1],kind:r[2],amount:r[3],paid:r[4],method:r[5],category:r[6],reference:`${r[2]==='client'?'CLI':r[2]==='supplier'?'ACH':'DEP'}-${String(1041+i)}`} });
 return {entries,opening:200000,sales:3784500,ingredientCost:1362000,losses:84500,audit:[{id:'init',date:new Date().toISOString(),message:'Jeu de démonstration initialisé — données fictives'}]};
}
