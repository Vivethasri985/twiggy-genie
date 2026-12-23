"use client";
import {useEffect,useRef} from "react";
import {AppShell} from "@/components/open-kitchen/AppShell";
import {useKitchen} from "@/components/open-kitchen/useKitchen";
import {Composer} from "@/components/open-kitchen/Composer";
import {Thread} from "@/components/open-kitchen/Thread";
import "./genie.css";
export default function Home(){
const k=useKitchen(),last=k.messages.at(-1);
const thread=useRef<HTMLDivElement>(null);
useEffect(()=>{const area=thread.current;if(area)area.scrollTop=area.scrollHeight},[k.messages]);
return <main className="kitchen"><AppShell account={k.account}/>
<div className="workspace">
<section className="dialogue"><div className="thread" ref={thread}>
{!last?<h1>{k.loading?"Loading…":"What are you craving today?"}</h1>:<Thread k={k}/>}
{k.notice&&<p role="alert">{k.notice}</p>}</div>
<div className="dock"><Composer k={k}/></div></section>
<aside>{k.cart?.restaurant?.name} ₹{k.cart?.total}
{k.approval&&<button onClick={()=>k.send("yes",k.approval?.extra)}>Place order</button>}</aside>
</div></main>
}