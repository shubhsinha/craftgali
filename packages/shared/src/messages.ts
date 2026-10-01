/** True when a message reads like a request to pay before the handover. Pure;
    the API flags it on the way in and the chat view flags it on screen. */
export function looksLikeAdvancePayment(body: string) {
  return /\b(upi|paytm|gpay|phonepe|advance|deposit|token amount|transfer (?:the )?money|send (?:the )?money|pay (?:me )?(?:first|now|online))\b/i.test(body);
}
