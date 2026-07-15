import { test, expect } from '@playwright/test'

test('reduced motion neutralizes the infinite alarm flash animations', async ({ page }) => {
  // Emulate an OS-level "reduce motion" preference before load so the CSS
  // @media (prefers-reduced-motion: reduce) block applies.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')

  expect(await page.evaluate(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )).toBe(true)

  // The alarm-severity classes must not run a looping animation under reduced
  // motion — the stylesheet replaces the flash with a steady border.
  const animationNames = await page.evaluate(() => {
    const classes = ['numeric--alarm-red', 'numeric--alarm-yellow', 'numeric--alarm-cyan']
    return classes.map(cls => {
      const el = document.createElement('div')
      el.className = cls
      document.body.appendChild(el)
      const name = getComputedStyle(el).animationName
      el.remove()
      return name
    })
  })
  expect(animationNames).toEqual(['none', 'none', 'none'])
})
