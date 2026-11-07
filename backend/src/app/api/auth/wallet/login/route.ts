import {NextResponse,type NextRequest} from 'next/server';
import {api} from '@/lib/api';
import {loadEnv} from '@/lib/env';
import {rateLimit} from '@/lib/rate-limit';
import {clientIp} from '@/lib/request-info';
import {setSessionCookie} from '@/lib/session-cookie';
import {walletLogin} from '@/services/wallet-auth';

/** POST /api/auth/wallet/login { address, nonce, signature } — connexion par signature MetaMask. */
export const POST=api(async(req:NextRequest)=>{
  rateLimit(`login:${clientIp(req)??'anonymous'}`,loadEnv().rateLimit.loginPerMinute);
  const {body,token}=await walletLogin(req,(await req.json().catch(()=>({}))) as Record<string,unknown>);
  return setSessionCookie(NextResponse.json(body,{status:200}),token);
});
