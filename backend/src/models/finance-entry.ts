import {randomUUID} from 'node:crypto';
import {Schema,model,models,type InferSchemaType,type Model} from 'mongoose';
const PaymentSchema=new Schema({_id:{type:String,required:true},amount:{type:Number,required:true},method:{type:String,enum:['CASH','TRANSFER'],required:true},createdAt:{type:Date,required:true},actorId:{type:String,required:true}},{_id:false});
const schema=new Schema({
 _id:{type:String,default:()=>randomUUID()},organizationId:{type:String,required:true,index:true},idempotencyKey:{type:String,required:true},
 kind:{type:String,enum:['EXPENSE','SUPPLIER','SUPPLIER_SALE','CASH_IN','CASH_OUT'],required:true},label:{type:String,required:true,maxlength:160},party:{type:String,required:true,maxlength:120},category:{type:String,required:true,maxlength:60},reference:{type:String,required:true,maxlength:100},
 amount:{type:Number,required:true,min:1},currency:{type:String,required:true},decimals:{type:Number,required:true},paid:{type:Number,default:0},payments:{type:[PaymentSchema],default:[]},createdBy:{type:String,required:true},
 dueDate:{type:String,default:null},sourceType:{type:String,enum:['MANUAL','PURCHASE'],default:'MANUAL'},sourceId:{type:String,default:null},version:{type:Number,default:1}
},{timestamps:true,collection:'finance_entries'});
schema.index({organizationId:1,idempotencyKey:1},{unique:true});schema.index({organizationId:1,reference:1},{unique:true});schema.index({organizationId:1,sourceType:1,sourceId:1},{unique:true,partialFilterExpression:{sourceId:{$type:'string'}}});
export type FinanceEntry=InferSchemaType<typeof schema>;
export const FinanceEntryModel:Model<FinanceEntry>=(models.FinanceEntry as Model<FinanceEntry>)||model('FinanceEntry',schema);
