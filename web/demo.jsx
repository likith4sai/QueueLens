import React,{useState} from "react";
import {Brand,Card,Badge,Btn,Empty,code,statuses} from "./views.jsx";
const initial=()=>[{number:1,service:"Order pickup",status:"WAITING"},{number:2,service:"New order",status:"WAITING"}];
export function Demo({onExit}){
 const [tickets,setTickets]=useState(initial),[next,setNext]=useState(3),[customer,setCustomer]=useState(1),[service,setService]=useState("Order pickup");
 const active=tickets.find(t=>["CALLED","IN_SERVICE"].includes(t.status)),waiting=tickets.filter(t=>t.status==="WAITING"),view=tickets.find(t=>t.number===customer);
 const transition=(n,status)=>setTickets(ts=>ts.map(t=>t.number===n?{...t,status}:t));
 function join(){const n=next;setNext(n+1);setTickets(ts=>[...ts,{number:n,service,status:"WAITING"}]);setCustomer(n)}
 function reset(){setTickets(initial());setNext(3);setCustomer(1);setService("Order pickup")}
 return <div className="landing demo-page"><a className="skip-link" href="#main-content">Skip to main content</a><header className="landing-head"><Brand/><Badge tone="amber">Interactive sample</Badge></header><main id="main-content" tabIndex={-1} className="demo-content">
 <div className="section-head"><div><h1>Try a queue in action</h1><p className="lead">A fictional service desk. Practice without creating a business workspace.</p></div><div className="row"><Btn kind="secondary" onClick={reset}>Reset sample</Btn><Btn onClick={onExit}>Back to setup</Btn></div></div>
 <div className="notice">This is an isolated, in-memory demonstration of the basic journey. It does not use the live backend, save customer data, or represent real performance. Open a workspace to try the complete product.</div>
 <div className="panels demo-panels"><Card><h2>Customer view</h2><p className="muted">See your ticket after each staff action.</p>{view?<div className="demo-ticket" aria-live="polite"><Badge tone={view.status==="CALLED"?"green":""}>{statuses[view.status]}</Badge><div className="ticket-number">{code(view.number)}</div><h3>{view.service}</h3>{view.status==="WAITING"?<p>{waiting.filter(t=>t.number<view.number&&t.service===view.service).length} ahead in this service</p>:view.status==="CALLED"?<p className="notice">It's your turn! Go to Counter 1.</p>:view.status==="IN_SERVICE"?<p>Service in progress.</p>:<p>Visit completed.</p>}</div>:<Empty>No ticket selected.</Empty>}
 <label>Choose a service<select value={service} onChange={e=>setService(e.target.value)}><option>Order pickup</option><option>New order</option></select></label><Btn disabled={tickets.length>=12} onClick={join}>Join sample queue</Btn></Card>
 <Card><h2>Staff view</h2><p className="muted">Counter 1 - fictionally trained for both services.</p>{active?<div className="serving"><small>{statuses[active.status]}</small><strong>{code(active.number)}</strong><span>{active.service}</span></div>:<Empty>No customer at counter.</Empty>}
 <div className="row">{!active?<Btn disabled={!waiting.length} onClick={()=>transition(waiting[0].number,"CALLED")}>Call next sample ticket</Btn>:active.status==="CALLED"?<Btn onClick={()=>transition(active.number,"IN_SERVICE")}>Start sample service</Btn>:<Btn onClick={()=>transition(active.number,"COMPLETED")}>Complete sample service</Btn>}</div><h3>Waiting tickets</h3>{waiting.length?waiting.map(t=><div className="item" key={t.number}><b>{code(t.number)}</b><span>{t.service}</span></div>):<Empty>Queue clear.</Empty>}</Card></div>
 <Card><h2>Sample outcomes</h2><div className="row"><Badge>{waiting.length} waiting</Badge><Badge>{tickets.filter(t=>t.status==="COMPLETED").length} completed</Badge></div><p className="muted">Sample counters update only from this page's actions. Reset or leave the demo to discard it.</p></Card>
 </main></div>
}
