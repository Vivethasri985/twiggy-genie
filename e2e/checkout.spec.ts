import {test,expect,type Page} from "@playwright/test";
import {randomUUID} from "node:crypto";
export const intent="Something spicy under ₹300 in 30 minutes";
async function send(p:Page,text:string){
 const input=p.getByLabel("Message Genie");
 await input.fill(text);await input.press("Enter");
}
async function signup(p:Page){
 await p.goto("/settings/tokens");
 await p.getByRole("button",{name:"Create an account"}).click();
 await p.locator("[name=name]").fill("Veda");
 await p.locator("[name=email]").fill(randomUUID()+"@example.com");
 await p.locator("[name=password]").fill(randomUUID());
 await p.locator("[name=city]").selectOption("Bengaluru");
 await p.locator("[name=diet]").selectOption("veg");
 await p.locator("[value=peanut]").check();
 await p.getByRole("button",{name:"Create account"}).click();
 await expect(p.getByText("Sign out")).toBeVisible();
 await p.getByText(/Back to Genie/).click();
}
test("checkout with an intervening refusal",async({page:p})=>{
 await p.goto("/");
 await expect(p.getByText(/Talk to Genie/)).toBeVisible();
 if(process.env.CAPTURE_BASELINE)await p.screenshot({path:"docs/qa/before-landing.png"});
 await signup(p);
 await expect(p.getByLabel("Edit preferences",{exact:true})).toBeVisible();
 await send(p,intent);
 await expect(p.getByText("Mysore Masala Dosa",{exact:true})).toBeVisible();
 if(process.env.CAPTURE_BASELINE)await p.screenshot({path:"docs/qa/before-ordering.png"});
 const r=await p.request.post("/api/commerce/add_to_cart",{headers:{Origin:new URL(p.url()).origin},data:{dish_id:"D2103"}});
 expect((await r.json()).error.code).toBe("ALLERGEN_CONFLICT");
 await p.getByRole("button",{name:"Review order"}).click();
 await p.getByRole("button",{name:/Place order/}).click();
 await expect(p.locator("article").getByText(/Order placed at/)).toBeVisible();
 await send(p,"track order");
 await expect(p.locator("article").getByText(/Your latest order is/)).toBeVisible();
});

