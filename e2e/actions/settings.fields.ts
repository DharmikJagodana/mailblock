import type { Locator, Page } from '@playwright/test';
import { field } from './actions';

export type Kind = 'num' | 'color' | 'select' | 'pick' | 'toggle' | 'tag' | 'text' | 'pad' | 'combo' | 'border';

/** Change one setting the way a person does: type in its box, pick an option, press its switch. */
export async function change(page: Page, sec: Locator, name: string, kind: Kind, input: string | number) {
  const f = field(sec, name);
  switch (kind) {
    case 'num': {
      const i = f.locator('input').first();
      await i.fill(String(input));
      return i.press('Enter');
    }
    case 'color':
      return f.locator('input.mb-input').fill(String(input));
    case 'select':
      return f.locator('select').first().selectOption(String(input));
    case 'pick':
      return f.getByRole('radio', { name: String(input), exact: true }).click();
    case 'toggle':
      return sec.locator('.mb-toggle', { hasText: name }).first().click();
    case 'tag': {
      const i = f.locator('[contenteditable=true]').first();
      await i.click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Delete');
      await page.keyboard.type(String(input));
      return i.blur();
    }
    case 'text':
      return f.locator('input, textarea').first().fill(String(input));
    case 'pad': {
      const same = f.getByRole('button', { name: 'Same on all sides' });
      if (await same.isVisible()) await same.click();
      const i = f.locator('input').first();
      await i.fill(String(input));
      return i.press('Enter');
    }
    case 'combo': {
      const i = f.locator('input').first();
      await i.fill(String(input));
      return i.press('Enter');
    }
    case 'border': {
      const i = f.locator('input').first();
      await i.fill(String(input));
      return i.press('Enter');
    }
  }
}

