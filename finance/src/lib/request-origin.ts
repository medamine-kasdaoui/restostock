/** Explicit origins only; never trust forwarded host headers as an allowlist. */
export function allowedOrigin(origin:string|null,requestUrl:string,appUrl?:string,development=false):boolean {
 if(!origin||origin==='null')return false;
 try {
 const source=new URL(origin),target=new URL(requestUrl);
 if(source.origin!==origin)return false;
 if(appUrl&&source.origin===new URL(appUrl).origin)return true;
 if(source.origin===target.origin)return true;
 const loopback=(h:string)=>h==='localhost'||h==='127.0.0.1'||h==='[::1]';
 return development&&loopback(source.hostname)&&loopback(target.hostname)&&source.protocol===target.protocol&&source.port===target.port;
 }catch{return false;}
}
