import React,{useState,useEffect,useRef} from "react";
import {Card,Btn,Badge} from "./views.jsx";
const get=k=>{try{return localStorage.getItem(k)}catch{return null}};
const set=(k,v)=>{try{localStorage.setItem(k,v);return true}catch{return false}};
const lock=(k,fn)=>navigator.locks?navigator.locks.request(k,fn):fn();
const supported=()=>isSecureContext&&"Notification" in window&&"serviceWorker" in navigator;
const pref=id=>"ql_notification_pref_"+id;
const marker=(id,channel)=>"ql_turn_marker_"+id+"_"+channel;
const tag=(id,n)=>"ql-turn-"+id+"-"+n;
function waitReady(){let timer;return Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Notification service did not become ready")),5000)})]).finally(()=>clearTimeout(timer))}
function tone(ctx){
 // Single short non-musical attention tone, not a ringtone or copyrighted melody.
 const o=ctx.createOscillator(),g=ctx.createGain(),now=ctx.currentTime;o.type="sine";o.frequency.value=880;g.gain.setValueAtTime(0,now);g.gain.linearRampToValueAtTime(.12,now+.02);g.gain.exponentialRampToValueAtTime(.001,now+.25);o.connect(g);g.connect(ctx.destination);o.start(now);o.stop(now+.27);
}
export function TurnAlerts({id,ticket,counter,connection}){
 const [system,setSystem]=useState(false),[sound,setSound]=useState(false),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const reg=useRef(null),audio=useRef(null),alive=useRef(true),latest=useRef(null),ownMarkers=useRef({}),systemRef=useRef(false),soundRef=useRef(false);
 latest.current={status:ticket.status,called:ticket.called_at,n:ticket.number,connection};systemRef.current=system;soundRef.current=sound;
 const terminal=["COMPLETED","CANCELLED","NO_SHOW"].includes(ticket.status),callKey=ticket.status==="CALLED"&&ticket.called_at?ticket.number+":"+ticket.called_at:null;
 const canNotify=supported(),canSound=!!(window.AudioContext||window.webkitAudioContext);
 useEffect(()=>{
  alive.current=true;
  if(canNotify&&Notification.permission==="granted"&&get(pref(id))==="on"){
   navigator.serviceWorker.getRegistration("/").then(r=>{if(alive.current&&r?.active&&get(pref(id))==="on"){reg.current=r;setSystem(true)}}).catch(()=>{});
  }
  const sync=e=>{if(e.key===pref(id)&&e.newValue==="off"){systemRef.current=false;setSystem(false);setMessage("Browser alerts were turned off in another tab.")}};window.addEventListener("storage",sync);
  return()=>{window.removeEventListener("storage",sync);alive.current=false;audio.current?.close().catch(()=>{});audio.current=null};
 },[id]);
 async function enableSystem(){
  if(!canNotify){setMessage("Browser notifications are unavailable here. Keep this page open.");return}
  if(Notification.permission==="denied"){setMessage("Notifications are blocked in browser settings. You can still use on-page status or sound.");return}
  setBusy(true);setMessage("");
  try{
   // Permission requested directly in a user click, before async registration.
   const permission=await Notification.requestPermission();
   if(permission!=="granted"){setMessage("Permission not granted. Your ticket status still works.");return}
   await navigator.serviceWorker.register("/turn-alerts.js",{scope:"/"});
   const r=await waitReady();if(!alive.current)return;reg.current=r;set(pref(id),"on");systemRef.current=true;setSystem(true);setMessage("Browser alerts enabled for this workspace while the ticket page receives updates.");
  }catch(e){setMessage("Browser alert setup failed. Keep the page open for visible updates.")}finally{if(alive.current)setBusy(false)}
 }
 async function disableSystem(){
  systemRef.current=false;setSystem(false);set(pref(id),"off");setMessage("Browser alerts turned off.");
  try{for(const n of await reg.current?.getNotifications({tag:tag(id,ticket.number)})??[])n.close()}catch{}
 }
 async function enableSound(){
  if(!canSound){setMessage("Sound alerts are unavailable in this browser.");return}
  try{const Audio=window.AudioContext||window.webkitAudioContext;audio.current??=new Audio();await audio.current.resume();if(!alive.current)return; if(audio.current.state!=="running")throw Error("Audio unavailable");tone(audio.current);soundRef.current=true;setSound(true);setMessage("Sound enabled for this tab. You should hear a short test tone.")}catch{setMessage("Sound could not be enabled. Use visible ticket status.")}
 }
 function disableSound(){soundRef.current=false;setSound(false);setMessage("Sound alerts turned off.")}
 useEffect(()=>{
  if(!callKey||!["Live","Polling"].includes(connection)||terminal)return;
  const current=()=>alive.current&&latest.current.n===ticket.number&&latest.current.status==="CALLED"&&latest.current.called===ticket.called_at&&["Live","Polling"].includes(latest.current.connection);
  const once=(channel,fn)=>lock(marker(id,channel),async()=>{
   if(!current()||(channel==="system"?(!systemRef.current||get(pref(id))==="off"):!soundRef.current))return;const k=marker(id,channel);
   // Claim an attempt before asynchronous delivery. Ignore stale recalls for this ticket.
   const seen=v=>v===callKey||(v?.startsWith(ticket.number+":")&&v>=callKey);
   if(seen(get(k))||seen(ownMarkers.current[channel]))return;
   ownMarkers.current[channel]=callKey;set(k,callKey);await fn();
  });
  if(system&&reg.current&&canNotify&&Notification.permission==="granted"){
   once("system",async()=>{
    if(!systemRef.current||get(pref(id))==="off"||!current())return false;
    await reg.current.showNotification("QueueLens — your turn",{body:"Ticket Q"+String(ticket.number).padStart(3,"0")+" - Proceed to "+counter+".",tag:tag(id,ticket.number),renotify:true,data:{url:"/?join="+id}});
    // Close if a more recent state superseded delivery while permission/UI was busy.
    if(!current()){for(const n of await reg.current.getNotifications({tag:tag(id,ticket.number)}))n.close()}
    return true;
   }).catch(()=>{if(alive.current)setMessage("Browser alert could not be displayed. Check the ticket status here.")});
  }
  if(sound&&audio.current?.state==="running")once("sound",async()=>{if(!soundRef.current||!current())return false;tone(audio.current);return true}).catch(()=>{});
 },[callKey,connection,system,sound]);
 useEffect(()=>{
  if(ticket.status==="CALLED")return;
  // A called notification is no longer accurate after requeue, serving or terminal.
  const cleanup=async()=>{try{const r=reg.current??(canNotify?await navigator.serviceWorker.getRegistration("/"):null);if(!r||latest.current.status==="CALLED")return;for(const n of await r.getNotifications({tag:tag(id,ticket.number)}))n.close()}catch{}};
  cleanup();
 },[ticket.status,id,ticket.number]);
 if(terminal)return null;
 return <Card className="turn-alerts"><div className="section-head"><div><h2>Turn alerts</h2><p className="muted">Your live ticket status is always the source of truth.</p></div><Badge tone={system||sound?"green":""}>{system||sound?"Enabled":"Optional"}</Badge></div>
 <p>Keep this page open and connected. Browser alerts may appear while it is in the background, but delivery is not guaranteed if the browser suspends or closes it. Notifications display your ticket number and counter, including on supported lock screens.</p>
 <div className="row"><Btn kind="secondary" aria-pressed={system} disabled={busy||!canNotify} onClick={system?disableSystem:enableSystem}>{system?"Turn off browser alerts":"Enable browser alerts"}</Btn><Btn kind="secondary" aria-pressed={sound} disabled={!canSound} onClick={sound?disableSound:enableSound}>{sound?"Turn off sound":"Enable sound"}</Btn></div>
 {!canNotify&&<p className="muted">This browser or connection does not support browser alerts.</p>}
 {message&&<p role="status" className="alert-feedback">{message}</p>}
 </Card>
}
