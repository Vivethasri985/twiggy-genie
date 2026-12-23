"use client";
import {Tray,Sheet} from "@/components/open-kitchen/Tray";

import {useEffect,useRef,useState} from "react";
import {AppShell} from "@/components/open-kitchen/AppShell";
import {useKitchen} from "@/components/open-kitchen/useKitchen";
import {Composer} from "@/components/open-kitchen/Composer";
import {Thread} from "@/components/open-kitchen/Thread";
import "./genie.css";
export default function Home(){
const k=useKitchen(),last=k.messages.at(-1);
const [sheet,setSheet]=useState<"review"|"pass"|null>(null);
const open=()=>setSheet("review");
const thread=useRef<HTMLDivElement>(null);
useEffect(()=>{const area=thread.current;if(area)area.scrollTop=area.scrollHeight},[k.messages]);
return <main className="kitchen"><AppShell account={k.account}/>
<div className="workspace">
<section className="dialogue"><div className="thread" ref={thread}>
{!last?<h1>{k.loading?"Loading…":"What are you craving today?"}</h1>:<Thread k={k}/>}
{k.notice&&<p role="alert">{k.notice}</p>}</div>
<div className="dock"><button className="bar between" onClick={open}>Your tray · {k.cart?.item_count??0} items · ₹{k.cart?.total??0} <b>Review</b></button><Composer k={k}/></div></section>
<aside><Tray k={k} open={open}/></aside>{sheet==="review"&&<Sheet title="Review your order" close={()=>setSheet(null)}><Tray k={k} review open={open} close={()=>setSheet(null)}/></Sheet>}
</div></main>
}