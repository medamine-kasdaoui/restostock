import {NextResponse,type NextRequest} from 'next/server';
import {api} from '@/lib/api';
import {loadEnv} from '@/lib/env';
import {loadAuth} from '@/lib/guards';
import {rateLimit} from '@/lib/rate-limit';
import {clientIp} from '@/lib/request-info';
import {createChallenge} from '@/services/wallet-auth';

/** POST /api/auth/wallet/challenge { address, purpose: LOGIN|LINK } — message EIP-4361 a signer dans MetaMask. */
export const POST=api(async(req:NextRequest)=>{
  rateLimit(`wallet-challenge:${clientIp(req)??'anonymous'}`,loadEnv().rateLimit.loginPerMinute);
  const body=(await req.json().catch(()=>({}))) as Record<string,unknown>;
  const auth=body.purpose==='LINK'?await loadAuth(req):null;
  return NextResponse.json(await createChallenge(req,body,auth&&auth!=='suspended'?auth:null));
});
