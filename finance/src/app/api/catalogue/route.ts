import {catalogue} from '@/lib/commerce';
export async function GET(){return Response.json({restaurantId:'resto-demo',name:'Le Bistrot',products:catalogue,currency:'TND',demo:true});}
