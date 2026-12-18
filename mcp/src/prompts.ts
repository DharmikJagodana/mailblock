/** Guide and prompts that teach an AI how to work with mailblocks. */

export const GUIDE = `mailblocks builds HTML emails from a JSON design. The server stores nothing: create_design returns a design, and every design tool takes the design and returns the changed one, which you pass to the next call. get_outline shows the structure with ids. render_email turns a design into client-ready HTML; check_email finds accessibility and email client problems. Saving the finished design is up to the app you work in.

## Structure
- A design has body settings (width, background, font, preheader) and rows.
- A row has 1 to 4 columns (ratios such as [1,1] or [1,2]); each column holds blocks.
- Blocks: heading, text, image, button, divider, spacer, html, social, menu, video, table, field (one data value), repeater (table or list over items), timer (countdown), custom.
- Consecutive rows can form a group that repeats once per item (e.g. a product card of three rows).
- describe_block shows every prop of a block type with defaults.

## Style comes from the theme
- Prefer theme variants and surfaces over fixed colours: set_variant (row "hero", "padded"; column "card"; group "cards"; button "outline", "secondary", "link"; heading "h1".."h4", "eyebrow"; text "lead", "small", "caption") and set_surface ("default", "muted", "inverse", "brand").
- Props can hold theme tokens such as "{color.primary}", "{size.lg}", "{space.lg} {layout.gutter}". Fixed values always win over the theme.
- To style with a brand theme, pass the theme JSON as theme to render_email. get_base_theme shows every token you can set. set_theme_overrides changes tokens for this design only.

## Content
- get_content_fields lists every writable text, link and image with a hint and a length limit; set_content writes them. Layout and style stay as they are.
- Merge tags are written {{item.name}}, {{item.<fieldId>}}, {{company.name}}. Data comes as plain JSON when rendering.
- Tags take formats: {{item.due | date: "long"}}, {{item.due | date: "dd/MM/yyyy"}}, {{item.amount | currency: "EUR"}}, {{item.amount | number: 2}}, {{item.rate | percent}}, {{item.views | compact}}, {{item.first_name | default: "there"}}, {{item.name | upper}}. Dates and numbers follow the reader's locale.
- Email-wide defaults go in body.formats (locale, timezone, calendar, numbering, dateFormat, currency). For one reader, pass recipient { locale, languages, timezone } to render_email (languages: best first, or an Accept-Language header): it picks their language version and formats.

## Good email practice
- One clear goal and one main button. Subject under 60 characters; preheader adds to it.
- Every meaningful image has alt text. Headings go in order (h1, then h2).
- Use PNG or JPG images over https. Keep the email under about 100 KB (Gmail clips larger ones).
- Body text at least 14px; contrast at least 4.5:1 (check_email reports it).`;

interface PromptDef {
  name: string;
  description: string;
  arguments: { name: string; description: string; required?: boolean }[];
  build: (args: Record<string, string>) => string;
}

export const PROMPTS: PromptDef[] = [
  {
    name: 'design_email',
    description: 'Design a new email from a goal, using the theme and good email practice.',
    arguments: [
      { name: 'goal', description: 'What the email is for, e.g. "send a quote and get it signed"', required: true },
      { name: 'audience', description: 'Who reads it' },
    ],
    build: (a) => `Design an email.

Goal: ${a.goal}
${a.audience ? `Audience: ${a.audience}\n` : ''}
Steps:
1. Read the mailblocks://guide resource if you haven't.
2. create_design. Keep the design it returns and pass the latest one to every following call.
3. Build the body with apply_operations in one batch: a hero row (variant "hero"), the main message, one primary button, supporting content. Use variants and surfaces, not fixed colours.
4. Write the copy: get_content_fields, then set_content with subject (under 60 characters), preheader, headings, text, button labels and alt text.
5. check_email and fix every error and warning. Then render_email with includeHtml false to confirm the size and the client report.
6. Summarise the email's structure and hand back the final design JSON for the app to save.`,
  },
  {
    name: 'make_theme',
    description: 'Create a brand theme (tokens, surfaces, variants) and try it on a design.',
    arguments: [
      { name: 'brand', description: 'Brand name', required: true },
      { name: 'colors', description: 'Brand colours, e.g. "primary #5b21b6, accent #f59e0b"' },
      { name: 'mood', description: 'Look and feel, e.g. "calm, premium, lots of white space"' },
    ],
    build: (a) => `Create an email theme for ${a.brand}.
${a.colors ? `Colours: ${a.colors}\n` : ''}${a.mood ? `Mood: ${a.mood}\n` : ''}
Steps:
1. get_base_theme to see every token, surface and variant you can change.
2. Write theme JSON with only what differs: tokens.color (primary, secondary, accent, text, heading, muted, link, background, surface, surfaceMuted, inverse, border), tokens.font (body, heading: full stacks ending in a web-safe font), sizes, spacing and radius if the mood needs it, dark.color for dark mode, and any element variants the brand needs (e.g. elements.button.primary, elements.row.hero).
3. Check contrast: text on surface and button text on button colour at least 4.5:1. Avoid rgba() for anything that matters (Outlook on Windows drops it).
4. validate_theme.
5. create_design with a few rows, then render_email with the theme JSON as theme (includeHtml false) and check_email to confirm it reads well, including dark mode.
6. Report the tokens you chose and hand back the theme JSON for the app to save.`,
  },
];
