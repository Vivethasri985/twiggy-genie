import {memo} from "react";
import {ReadReply} from "@/app/voice";
import {DishRecommendation} from "./DishRecommendation";
import {GenieMascot} from "./GenieMascot";
import type {Message,Kitchen,Send} from "./useKitchen";
import type {Restrictions} from "@/lib/genie/events";
const Turn=memo(function Turn({m,send,active,first,limits}:{m:Message;send:Send;active:boolean;first:boolean;limits?:Restrictions}){
const pick=m.dishes?.role==="pick"?m.dishes.items[0]:null;
const fits=pick&&m.dishes?.matches===1&&m.reply.includes("One dish fits.");
return <article><div className="bubble">{m.user}</div><div className="answer"><GenieMascot/><div>
{fits?<><h2>One dish <em>fits.</em></h2><p>Here’s why I picked it.</p></>:<p className="reply">{m.reply}</p>}
{m.fallback&&<p>Basic search · Gemini unavailable</p>}
{pick&&<DishRecommendation first={first} dish={pick}/>}
{m.dishes?.role==="options"&&m.dishes.items.map((d,i)=><div className="option row" key={d.id}><span>{i+1}. {d.name} · {d.restaurant.name} · ₹{d.price} · ~{d.eta_minutes} min</span>{active&&<button className="pill" onClick={()=>send("the "+["first","second","third","fourth","fifth"][i]+" one")}>Choose</button>}</div>)}
{active&&pick&&<div className="actions row">{(!limits?.budget||2*pick.price<=limits.budget)&&<button onClick={()=>send("Make it two")}>Make it two</button>}{pick.spice_level>=2&&<button onClick={()=>send("Swap for something less spicy")}>Something milder</button>}{limits?.minutes&&<button onClick={()=>send("Allow "+(limits.minutes!+15)+" min for more options")}>Allow {limits.minutes+15} min for more options</button>}<button onClick={()=>send("Show me other options")}>Show alternatives</button></div>}
{m.reply&&<ReadReply text={m.reply}/>}
</div></div></article>});
export function Thread({k}:{k:Kitchen}){return <><div role="status" className="sr-only">{k.busy?"Working…":k.messages.at(-1)?.reply}</div>{k.messages.map((m,i)=><Turn key={i} m={m} first={!i} active={!k.busy&&i===k.messages.length-1} limits={k.limits} send={k.send}/>)}</>}
