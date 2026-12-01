import {useCallback,useEffect,useRef,useState} from 'react';
import {festappClient as client,festappConnection as connection} from './festappSession.js';
import {accountingApi,accountingFailure} from './accountingApi.js';

const api=client&&accountingApi(client,connection.spaceId);
const EMPTY={entries:[],funds:[],events:[],legacy:[],canWrite:false};

export default function useAccounting(){
 const [userId,setUserId]=useState(null);
 const [snapshot,setSnapshot]=useState(null);
 const [failure,setFailure]=useState(null);
 const request=useRef(0);

 useEffect(()=>{
  if(!client)return;
  const {data}=client.auth.onAuthStateChange((_event,session)=>setUserId(session?.user?.id||null));
  return ()=>data.subscription.unsubscribe();
 },[]);

 const refresh=useCallback(async()=>{
  if(!userId)return;
  const serial=++request.current;
  try{
   const next=await api.read(userId);
   if(serial===request.current){setSnapshot({userId,next});setFailure({userId,text:''});}
  }catch(error){
   if(serial===request.current){
    if(['MEMBERSHIP_REQUIRED','42501','PGRST301'].includes(error?.code))setSnapshot(null);
    setFailure({userId,text:accountingFailure(error)});
   }
  }
 },[userId]);

 useEffect(()=>{
  if(!userId){setSnapshot(null);setFailure(null);return;}
  void refresh();
  const interval=setInterval(refresh,10_000);
  window.addEventListener('focus',refresh);
  window.addEventListener('online',refresh);
  return ()=>{
   ++request.current;
   clearInterval(interval);
   window.removeEventListener('focus',refresh);
   window.removeEventListener('online',refresh);
  };
 },[userId,refresh]);

 const ready=!!userId&&snapshot?.userId===userId;
 return {api,ready,signedIn:!!userId,refresh,error:failure?.userId===userId?failure.text:'',
  ...(ready?snapshot.next:EMPTY)};
}
