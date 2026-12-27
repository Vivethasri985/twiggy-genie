import { quickSearchNotice } from "@/lib/ui/copy";
import { formatINR } from "@/lib/ui/currency";
import { replyUnderBlocks, visibleReply } from "@/lib/ui/optionsReply";
import { GroupTable } from "./GroupTable";
import { useTracking, OrderTimeline } from "./OrderTimeline";
import { mood } from "@/lib/ui/mood";
import { SafetyIntervention } from "./SafetyIntervention";
import { memo } from "react";
import { ReadReply } from "@/app/voice";
import { DishRecommendation } from "./DishRecommendation";
import { GenieMascot } from "./GenieMascot";
import type { Message, Kitchen, Send } from "./useKitchen";
import type { Restrictions } from "@/lib/genie/events";
const Turn = memo(function Turn({
  m,
  send,
  active,
  first,
  limits,
  pose,
  quantity,
}: {
  pose: string;
  quantity: number;
  m: Message;
  send: Send;
  active: boolean;
  first: boolean;
  limits?: Restrictions;
}) {
  const pick = m.dishes?.role === "pick" ? m.dishes.items[0] : null;
  const fits =
    pick && m.dishes?.matches === 1 && m.reply.includes("One dish fits.");
  // Option cards already list the dishes; hide only lines that repeat them.
  const cards = m.dishes?.role === "options" ? m.dishes.items : [];
  // A group card says everything its reply says; the reply stays for Read aloud.
  const shown = m.group ? "" : visibleReply(m.reply, cards);
  const blocks = m.steps.filter(
    (t) => "outcome" in t && t.outcome === "blocked",
  );
  // Under safety cards, keep any warning the cards don't already cover.
  const extra = replyUnderBlocks(
    shown,
    blocks.map((t) =>
      "outcome" in t
        ? {
            status: t.status,
            allergens: t.detail?.allergens,
            dish: t.detail?.dish_name,
          }
        : {},
    ),
  );
  return (
    <article>
      <div className="bubble">{m.user}</div>
      <div className="answer">
        <GenieMascot mood={pose} />
        <div>
          {blocks.map(
            (t) =>
              "outcome" in t && (
                <SafetyIntervention
                  key={t.id}
                  t={t}
                  send={send}
                  active={active}
                  quantity={quantity}
                />
              ),
          )}
          {blocks.length ? (
            extra && <p className="reply">{extra}</p>
          ) : fits ? (
            <>
              <h2>
                One dish <em>fits.</em>
              </h2>
              <p>Here’s why I picked it.</p>
            </>
          ) : pick ? null : (
            shown && <p className="reply">{shown}</p>
          )}
          {(fits || (blocks.length > 0 && !extra)) &&
            m.reply.startsWith(quickSearchNotice) && <p>{quickSearchNotice}</p>}
          {pick && (
            <DishRecommendation
              first={first}
              dish={pick}
              limits={limits}
              summary={fits || blocks.length ? "" : m.reply}
            />
          )}
          {m.group && <GroupTable plan={m.group} send={send} active={active} />}
          {m.dishes?.role === "options" &&
            m.dishes.items.map((d, i) => (
              <div className="option" key={d.id}>
                <span className="optionNo">{i + 1}</span>
                <span className="optionMain">
                  <strong>{d.name}</strong>
                  <small>{d.restaurant.name}</small>
                </span>
                <span className="optionMeta">
                  <strong>{formatINR(d.price)}</strong>
                  <small>~{d.eta_minutes} min</small>
                </span>
                {active && (
                  <button
                    className="pill"
                    onClick={() =>
                      send(
                        "the " +
                          ["first", "second", "third", "fourth", "fifth"][i] +
                          " one",
                      )
                    }
                  >
                    Choose
                  </button>
                )}
              </div>
            ))}
          {active && pick && (
            <div className="actions row">
              {(!limits?.budget || 2 * pick.price <= limits.budget) && (
                <button onClick={() => send("Make it two")}>Make it two</button>
              )}
              {pick.spice_level >= 2 && (
                <button onClick={() => send("Swap for something less spicy")}>
                  Something milder
                </button>
              )}
              {limits?.minutes && (
                <button
                  onClick={() =>
                    send(
                      "Allow " +
                        (limits.minutes! + 15) +
                        " min for more options",
                    )
                  }
                >
                  Allow {limits.minutes + 15} min for more options
                </button>
              )}
              <button onClick={() => send("Show me other options")}>
                Show alternatives
              </button>
            </div>
          )}
          {m.reply && <ReadReply text={m.reply} />}
        </div>
      </div>
    </article>
  );
});
export function Thread({ k }: { k: Kitchen }) {
  const tracker = useTracking(k.messages.findLast((m) => m.order)?.order);
  return (
    <>
      <div role="status" className="sr-only">
        {k.busy ? "Working…" : k.messages.at(-1)?.reply}
      </div>
      {k.messages.map((m, i) =>
        m.note ? (
          m.reply &&
          !(k.messages[i - 1]?.note && k.messages[i - 1].reply === m.reply) ? (
            <p key={i} className="limitNote">
              {m.reply}
            </p>
          ) : null
        ) : (
          <Turn
            pose={mood({
              busy: i === k.messages.length - 1 && k.busy,
              listening: i === k.messages.length - 1 && k.listening,
              tickets: m.steps,
              live: tracker.state === "Live" && i === k.messages.length - 1,
              success: tracker.success && i === k.messages.length - 1,
            })}
            quantity={k.cart?.item_count ?? 0}
            key={i}
            m={m}
            first={!i}
            active={!k.busy && i === k.messages.length - 1}
            limits={k.limits}
            send={k.send}
          />
        ),
      )}
      <OrderTimeline tracker={tracker} send={k.send} />
    </>
  );
}
