import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { slugify } from '../../models/organization';
import { Registration, OnboardingMail } from '../../models/onboarding';
import { User, Organization, Membership, RestaurantSettings } from '../../models';
import { deliverMail, queueMail, encryptPayload, decryptPayload } from './mail';
import { credentialsMail, paymentMail, rejectedMail } from './templates';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const clean = (s: unknown) => typeof s === 'string' ? s.trim() : '';
const objectId = /^[a-f0-9]{24}$/i;
function view(r: any) { return { id: String(r._id), email: r.email, firstName: r.firstName, lastName: r.lastName, type: r.type, organizationName: r.organizationName, phone: r.phone, address: r.address, activity: r.activity, status: r.status, reason: r.reason, createdAt: r.createdAt, decidedAt: r.decidedAt, paidAt: r.paidAt, paymentExpiresAt: r.paymentExpiresAt }; }
async function dispatchDecisionMail(row: any) {
  const approved = row.status === 'AWAITING_PAYMENT';
  const message = await queueMail(row.id, approved ? 'payment' : 'rejected', row.email, approved ? 'RestoStock — Votre demande est acceptée' : 'RestoStock — Décision concernant votre inscription', decryptPayload(row.decisionPayload));
  await deliverMail(message.id);
}
export async function handlePublicOnboarding(request: Request, path: string[], deps: any) {
  const { fail, json, body } = deps;
  if (path.length === 2 && path[1] === 'registrations' && request.method === 'POST') {
    const b = await body(request); const fields: Record<string,string> = {};
    const data = { type: clean(b.type), organizationName: clean(b.organizationName), firstName: clean(b.firstName), lastName: clean(b.lastName), email: clean(b.email).toLowerCase(), phone: clean(b.phone), address: clean(b.address), activity: clean(b.activity) };
    if (!['RESTAURANT','SUPPLIER'].includes(data.type)) fields.type = 'Choisissez Restaurant ou Fournisseur.';
    for (const [k,max] of [['organizationName',120],['firstName',80],['lastName',80]] as const) if (!data[k] || data[k].length > max) fields[k] = `Entre 1 et ${max} caractères.`;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) || data.email.length > 160) fields.email = 'Adresse e-mail invalide.';
    if (!/^\+?[0-9 ()-]{8,25}$/.test(data.phone)) fields.phone = 'Numéro de téléphone invalide.';
    if (!data.address || data.address.length > 255) fields.address = 'Indiquez une adresse (255 caractères maximum).';
    if (data.activity.length > 120 || (data.type === 'SUPPLIER' && !data.activity)) fields.activity = 'Indiquez votre activité (120 caractères maximum).';
    let supplierProfile = null;
    if (data.type === 'SUPPLIER' && b.supplierProfile != null) {
      const zones = clean(b.supplierProfile.deliveryZones);
      const methods = b.supplierProfile.paymentMethods;
      if (zones.length < 2 || zones.length > 255 || !Array.isArray(methods) || methods.length < 1 || methods.length > 2 || !methods.every((m: unknown) => m === 'CASH' || m === 'ONLINE')) fields.supplierProfile = 'Vérifiez les zones de livraison et modes de paiement.';
      else supplierProfile = { deliveryZones: zones, paymentMethods: [...new Set(methods)] };
    }
    if (Object.keys(fields).length) return fail(400,'VALIDATION_ERROR','Vérifiez les informations saisies.',fields);
    if (await User.exists({email:data.email})) return fail(409,'EMAIL_TAKEN','Une demande ou un compte existe déjà avec cette adresse.');
    try { await Registration.create({...data, supplierProfile}); } catch (e: any) { if (e.code === 11000) return fail(409,'EMAIL_TAKEN','Une demande ou un compte existe déjà avec cette adresse.'); throw e; }
    return json({message:'Votre demande a été transmise à l’administrateur. Vous recevrez la décision par e-mail.'},202);
  }
  if (path.length !== 3 || path[1] !== 'demo-payments' || !/^[a-f0-9]{64}$/.test(path[2])) return fail(404,'NOT_FOUND','Lien de paiement introuvable.');
  let row: any = await Registration.findOne({paymentTokenHash:hash(path[2])}).select('+passwordHash +credentialPayload');
  if (!row) return fail(404,'NOT_FOUND','Lien de paiement introuvable.');
  if (row.status === 'ACTIVE') return json({status:'ACTIVE',organizationName:row.organizationName,message:'Ce paiement de démonstration a déjà été validé.'});
  if (!['AWAITING_PAYMENT','PROCESSING'].includes(row.status)) return fail(409,'INVALID_STATUS','Cette demande ne peut pas être réglée.');
  if (!row.paymentExpiresAt || row.paymentExpiresAt < new Date()) return fail(410,'PAYMENT_EXPIRED','Ce lien a expiré. Contactez l’administrateur pour obtenir un nouveau lien.');
  if (request.method === 'GET') return json({status:row.status,organizationName:row.organizationName,type:row.type,amount:0,currency:'TND',demo:true,expiresAt:row.paymentExpiresAt});
  if (request.method !== 'POST') return fail(405,'METHOD_NOT_ALLOWED','Méthode non autorisée.');
  const b = await body(request);
  if (!['success','failed'].includes(b.outcome)) return fail(400,'VALIDATION_ERROR','Choisissez un résultat de démonstration.');
  if (b.outcome === 'failed') return json({status:row.status,message:'Paiement démo échoué : aucun accès activé. Vous pouvez réessayer.'});
  row = await Registration.findOneAndUpdate({_id:row._id,$or:[{status:'AWAITING_PAYMENT'},{status:'PROCESSING',processingAt:{$lt:new Date(Date.now()-120000)}}]},{$set:{status:'PROCESSING',processingAt:new Date()}},{new:true}).select('+passwordHash +credentialPayload');
  if (!row) return fail(409,'PAYMENT_PROCESSING','La validation est déjà en cours. Actualisez dans un instant.');
  try {
    if (!row.passwordHash) {
      const password = `Rs9!${randomBytes(15).toString('base64url')}`;
      row = await Registration.findByIdAndUpdate(row.id,{$set:{passwordHash:await bcrypt.hash(password,12),credentialPayload:encryptPayload(credentialsMail(row.firstName,row.email,password))}},{new:true}).select('+passwordHash +credentialPayload');
    }
    const orgId = row.provisionOrganizationId; const userId = row.provisionUserId;
    const base = slugify(row.organizationName) || 'restaurant';
    await Organization.updateOne({_id:orgId},{$setOnInsert:{type:row.type,name:row.organizationName,status:'ACTIVE',phone:row.phone,address:row.address,activity:row.activity,contactEmail:row.email,supplierProfile:row.supplierProfile,...(row.type === 'RESTAURANT'?{slug:`${base}-${String(orgId).slice(-6)}`}:{})}},{upsert:true,runValidators:true});
    await User.updateOne({_id:userId},{$setOnInsert:{email:row.email,firstName:row.firstName,lastName:row.lastName,phone:row.phone,passwordHash:row.passwordHash,isActive:true,isPlatformAdmin:false,mustChangePassword:true,registrationId:row._id}},{upsert:true,runValidators:true});
    await Membership.updateOne({_id:row.provisionMembershipId},{$setOnInsert:{userId,organizationId:orgId,role:row.type === 'RESTAURANT'?'PATRON':'FOURNISSEUR',status:'ACTIVE',delegations:[]}},{upsert:true,runValidators:true});
    if (row.type === 'RESTAURANT') await RestaurantSettings.updateOne({_id:orgId},{$setOnInsert:{timezone:'Africa/Tunis',currency:'TND',currencyDecimals:3,openingHours:Array.from({length:7},(_,day)=>({day,closed:false,open:'08:00',close:'22:00'})),serviceModes:{onSite:true,takeaway:true,delivery:false},deliveryFee:'0.000',pendingOrderTimeoutMinutes:10}},{upsert:true,runValidators:true});
    const message = await queueMail(row.id,'credentials',row.email,'RestoStock — Votre accès et votre mot de passe provisoire',decryptPayload(row.credentialPayload));
    await Registration.updateOne({_id:row._id,status:'PROCESSING'},{$set:{status:'ACTIVE',paidAt:new Date()},$unset:{passwordHash:1,credentialPayload:1}});
    await deps.audit({userId:null,firstName:'Paiement',lastName:'de démonstration',role:'SYSTEM',organizationId:String(orgId)},'ONBOARDING_DEMO_PAYMENT_CONFIRMED',{type:'REGISTRATION',id:row.id,label:row.organizationName},{demo:true,amount:0,currency:'TND'});
    await deliverMail(message.id);
    return json({status:'ACTIVE',message:'Paiement de démonstration validé. Les identifiants ont été préparés pour votre adresse e-mail.'});
  } catch (error) {
    await Registration.updateOne({_id:row._id,status:'PROCESSING'},{$set:{status:'AWAITING_PAYMENT'}});
    if ((error as any)?.code === 11000) return fail(409,'EMAIL_TAKEN','Cette adresse est déjà associée à un compte. Contactez l’administrateur.');
    throw error;
  }
}
export async function handleAdminOnboarding(request: Request, path: string[], auth: any, deps: any) {
  const {fail,json,body}=deps;
  if (!auth.isPlatformAdmin) return fail(403,'FORBIDDEN','Réservé au super administrateur.');
  if (path[0] === 'registration-mails') {
    if (path.length === 1 && request.method === 'GET') return json({mode:process.env.MAIL_MODE,items:await OnboardingMail.find().sort({createdAt:-1}).limit(100).lean()});
    if (!objectId.test(path[1]??'')) return fail(404,'NOT_FOUND','E-mail introuvable.');
    const row:any = await OnboardingMail.findById(path[1]).select('+payload');if(!row)return fail(404,'NOT_FOUND','E-mail introuvable.');
    if (path.length === 3 && path[2] === 'retry' && request.method === 'POST') { await deliverMail(row.id);return json({message:'Tentative d’envoi terminée.'}); }
    if (path.length === 2 && request.method === 'GET') {
      if(process.env.MAIL_MODE !== 'demo')return fail(403,'FORBIDDEN','Le contenu des e-mails est consultable seulement en mode démo.');
      return json({id:row.id,to:row.to,subject:row.subject,...decryptPayload(row.payload)});
    }
  }
  if (path.length === 1 && request.method === 'GET') {
    const [items,pendingCount]=await Promise.all([Registration.find().sort({createdAt:-1}).limit(100),Registration.countDocuments({status:'PENDING'})]);
    return json({items:items.map(view),pendingCount});
  }
  if (!objectId.test(path[1]??'')) return fail(404,'NOT_FOUND','Demande introuvable.');
  if (path.length === 3 && path[2] === 'resend' && request.method === 'POST') {
    const row:any=await Registration.findById(path[1]).select('+decisionPayload');
    if(!row)return fail(404,'NOT_FOUND','Demande introuvable.');
    if(!['AWAITING_PAYMENT','REJECTED'].includes(row.status))return fail(409,'INVALID_STATUS','Cette demande n’attend pas un e-mail de décision.');
    await dispatchDecisionMail(row);return json({message:'Tentative d’envoi terminée.'});
  }
  if (path.length !== 3 || !['approve','reject'].includes(path[2]) || request.method !== 'POST')return fail(404,'NOT_FOUND','Action introuvable.');
  const b=await body(request);const reason=clean(b.reason);
  if(path[2] === 'reject' && (reason.length<5 || reason.length>500))return fail(400,'VALIDATION_ERROR','Précisez un motif de 5 à 500 caractères.');
  const existing:any=await Registration.findById(path[1]);if(!existing)return fail(404,'NOT_FOUND','Demande introuvable.');
  const approved=path[2] === 'approve';const token=randomBytes(32).toString('hex');
  const payload=approved?paymentMail(existing.firstName,existing.organizationName,token):rejectedMail(existing.firstName,existing.organizationName,reason);
  const row:any=await Registration.findOneAndUpdate({_id:existing._id,status:'PENDING'},{$set:{status:approved?'AWAITING_PAYMENT':'REJECTED',reason:approved?null:reason,decidedAt:new Date(),decidedByUserId:auth.userId,decisionPayload:encryptPayload(payload),...(approved?{paymentTokenHash:hash(token),paymentExpiresAt:new Date(Date.now()+72*3600000)}:{})}},{new:true}).select('+decisionPayload');
  if(!row)return fail(409,'INVALID_STATUS','Une décision a déjà été prise. Actualisez la liste.');
  await deps.audit(auth,approved?'REGISTRATION_APPROVED':'REGISTRATION_REJECTED',{type:'REGISTRATION',id:row.id,label:row.organizationName},approved?{}:{reason},null);
  await dispatchDecisionMail(row);
  return json({registration:view(row)});
}
