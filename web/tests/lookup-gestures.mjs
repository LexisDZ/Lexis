/**
 * Taps a word the way a reader does: at its real screen position, so the app's
 * own hit-testing (caret lookup, word and sentence boundaries) is what gets tested.
 * `times` = 2 is the double tap that asks for the sentence.
 */
export async function tapWord(page, selector, word, times = 1) {
  const point = await page.evaluate(async ([selector, word]) => {
    for (const element of document.querySelectorAll(selector)) {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const index = node.data.indexOf(word);
        if (index < 0) continue;
        element.scrollIntoView({ block: 'center', behavior: 'instant' });
        // A test acts faster than any reader: let a scroll the app started earlier come to rest before measuring.
        await new Promise((resolve) => {
          let last = window.scrollY, still = 0;
          const frame = () => {
            if (window.scrollY === last) { if (++still >= 5) return resolve(); } else { still = 0; last = window.scrollY; }
            requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        const box = range.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }
    }
    return null;
  }, [selector, word]);
  if (!point) throw new Error('No "' + word + '" inside ' + selector);
  for (let count = 0; count < times; count++) {
    if (count) await page.waitForTimeout(120);
    await page.mouse.click(point.x, point.y);
  }
}
