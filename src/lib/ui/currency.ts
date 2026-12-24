const rupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export function formatINR(amount: number) {
  return "₹" + rupees.format(amount);
}
export function formatReply(text: string) {
  return text.replace(/₹\s*(\d+(?:,\d+)*(?:\.\d+)?)/g, (_, value: string) =>
    formatINR(Number(value.replaceAll(",", ""))),
  );
}
