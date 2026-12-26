const rupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export function formatINR(amount: number) {
  return "₹" + rupees.format(amount);
}
export function formatReply(text: string) {
  // Replies are shown as plain text, so drop Markdown bold and heading marks
  // the model sometimes adds ("**Dosa Co 25**" shows as "Dosa Co 25").
  return text
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/₹\s*(\d+(?:,\d+)*(?:\.\d+)?)/g, (_, value: string) =>
      formatINR(Number(value.replaceAll(",", ""))),
    );
}
