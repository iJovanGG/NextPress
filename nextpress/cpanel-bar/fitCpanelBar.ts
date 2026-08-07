// Sets data-narrow on the bar: narrow below 768px, or when the wide layout
// needs more width than the bar has. Self-contained, because the inline script
// runs this source before React loads.
export function fitCpanelBar(bar: HTMLElement): void {
  // Wide first, so the parts have their natural width. No paint comes between
  // these two writes.
  bar.setAttribute("data-narrow", "false");

  const parts = bar.querySelectorAll<HTMLElement>("[data-np-fit]");
  let needed = 0;
  for (let index = 0; index < parts.length; index++) needed += parts[index].offsetWidth;

  const fits = window.innerWidth >= 768 && needed <= bar.clientWidth;
  bar.setAttribute("data-narrow", fits ? "false" : "true");
}
