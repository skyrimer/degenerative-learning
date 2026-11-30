import { createClient } from '@supabase/supabase-js';
import { createHistoryRemote } from './history-remote.js';

/** @type {{url:string,publishableKey:string}|null} */
const config=__HISTORY_SYNC_CONFIG__;

export function createAccountClient(onSession,onError){
  if(!config)return null;
  const client=createClient(config.url,config.publishableKey,{auth:{flowType:'pkce',detectSessionInUrl:true,persistSession:true,autoRefreshToken:true}});
  client.auth.onAuthStateChange((event,session)=>{
    // Supabase auth holds an internal lock during this callback. Run history requests after it returns.
    if(event!=='TOKEN_REFRESHED')setTimeout(()=>Promise.resolve(onSession(session?.user??null)).catch(onError),0);
  });
  const remote=createHistoryRemote({url:config.url,publishableKey:config.publishableKey,getSession:()=>client.auth.getSession()});
  return {
    remote,
    async signIn(){
      const {error}=await client.auth.signInWithOAuth({provider:'github',options:{redirectTo:new URL('./',location.href).href}});
      if(error)throw error;
    },
    async signOut(){const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;},
  };
}
