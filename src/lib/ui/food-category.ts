export const foods = {
  dosa: "dosa",
  idli: "idli and vada",
  rice: "rice dish",
  paneer: "paneer curry",
  chaat: "chaat",
  sweets: "Indian sweets",
  fish: "fish curry",
  biryani: "biryani",
  thali: "thali",
  noodles: "noodles",
  fried: "fried rice",
  chicken: "chicken curry",
  dal: "dal",
  custard: "fruit custard",
  brownie: "chocolate brownie",
  pavbhaji: "pav bhaji",
  vadapav: "vada pav",
  panipuri: "pani puri",
  paratha: "paratha",
  chillipaneer: "chilli paneer",
  manchurian: "veg manchurian",
};
type Category = keyof typeof foods;
const rules: [RegExp, Category][] = [
  [/dosa/i, "dosa"],
  [/idli|medu vada/i, "idli"],
  [/biryani/i, "biryani"],
  [/fried rice/i, "fried"],
  [/(lemon|jeera|curd) rice/i, "rice"],
  [/thali/i, "thali"],
  [/paneer butter|kadai paneer|paneer curry/i, "paneer"],
  [/chaat|bhel puri/i, "chaat"],
  [/gulab jamun/i, "sweets"],
  [/fish curry/i, "fish"],
  [/noodles/i, "noodles"],
  [/butter chicken|chicken curry/i, "chicken"],
  [/dal makhani/i, "dal"],
  [/custard/i, "custard"],
  [/brownie/i, "brownie"],
  [/pav bhaji/i, "pavbhaji"],
  [/vada pav/i, "vadapav"],
  [/pani puri|golgappa/i, "panipuri"],
  [/paratha/i, "paratha"],
  [/chilli paneer/i, "chillipaneer"],
  [/veg manchurian/i, "manchurian"],
];
export function category(name: string, cuisine?: string): Category | null {
  return (
    rules.find(([r]) => r.test(name))?.[1] ??
    (!name.trim() && cuisine === "Biryani" ? "biryani" : null)
  );
}
