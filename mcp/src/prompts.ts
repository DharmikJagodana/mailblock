/** Guide and prompts that teach an AI how to work with mailblocks. */

export const GUIDE = `mailblocks builds HTML emails from a JSON design. Work on a draft: create_design or open_template gives a draftId; every design tool takes it and saves the draft. get_outline shows the structure with ids. render_email turns a draft into client-ready HTML; check_email finds accessibility and email client problems. Save finished work with save_template.

## Structure
- A design has body settings (width, background, font, preheader) and rows.
- A row has 1 to 4 columns (ratios such as [1,1] or [1,2]); each column holds blocks.
- Blocks: heading, text, image, button, divider, spacer, html, social, menu, video, table, field (one data value), repeater (table or list over items), timer (countdown), custom.
- Consecutive rows can form a group that repeats once per item (e.g. a product card of three rows).
- describe_block shows every prop of a block type with defaults.

## Style comes from the theme
- Prefer theme variants and surfaces over fixed colours: set_variant (row "hero", "padded"; column "card"; group "cards"; button "outline", "secondary", "link"; heading "h1".."h4", "eyebrow"; text "lead", "small", "caption") and set_surface ("default", "muted", "inverse", "brand").
- Props can hold theme tokens such as "{color.primary}", "{size.lg}", "{space.lg} {layout.gutter}". Fixed values always win over the theme.
- set_theme points the design at a stored theme and version; set_theme_overrides changes tokens for this design only.

## Content
- get_content_fields lists every writable text, link and image with a hint and a length limit; set_content writes them. Layout and style stay as they are.
- Merge tags are written {{item.name}}, {{item.<fieldId>}}, {{company.name}}. Data comes as plain JSON when rendering.
- Tags take formats: {{item.due | date: "long"}}, {{item.due | date: "dd/MM/yyyy"}}, {{item.amount | currency: "EUR"}}, {{item.amount | number: 2}}, {{item.rate | percent}}, {{item.views | compact}}, {{item.first_name | default: "there"}}, {{item.name | upper}}. Dates and numbers follow the reader's locale.
- Email-wide defaults go in body.formats (locale, timezone, calendar, numbering, dateFormat, currency). For one reader, pass recipient { locale, languages, timezone } to render_email (languages: best first, or an Accept-Language header): it picks their language version and formats.

## Good email practice
- One clear goal and one main button. Subject under 60 characters; preheader adds to it.
- Every meaningful image has alt text. Headings go in order (h1, then h2).
- Use PNG or JPG images over https. Keep the email under about 100 KB (Gmail clips larger ones).
- Body text at least 14px; contrast at least 4.5:1 (check_email reports it).

## Components and versions
- Rows saved with save_rows_as_component become central components with versions and tags; linked rows render the version they ask for ("latest", 3, "v3", "stable").
- Themes and templates have versions and tags the same way.`;

interface PromptDef {
  name: string;
  description: string;
  arguments: { name: string; description: string; required?: boolean }[];
  build: (args: Record<string, string>) => string;
}

export const PROMPTS: PromptDef[] = [
  {
    name: 'design_email',
    description: 'Design a new email from a goal, using the theme, components and good email practice.',
    arguments: [
      { name: 'goal', description: 'What the email is for, e.g. "send a quote and get it signed"', required: true },
      { name: 'audience', description: 'Who reads it' },
      { name: 'themeId', description: 'Theme to use (see list_themes)' },
      { name: 'draftId', description: 'Id for the new draft' },
    ],
    build: (a) => `Design an email.

Goal: ${a.goal}
${a.audience ? `Audience: ${a.audience}\n` : ''}${a.themeId ? `Theme: ${a.themeId}\n` : ''}
Steps:
1. Read the mailblocks://guide resource if you haven't. Call list_components and list_themes to see what already exists.
2. create_design with draftId "${a.draftId || 'new-email'}". ${a.themeId ? `Then set_theme with themeId "${a.themeId}" (version "stable" if that tag exists, else "latest").` : 'If a theme fits, set_theme.'}
3. Insert existing header and footer components with insert_component where they exist, instead of building new ones.
4. Build the body with apply_operations in one batch: a hero row (variant "hero"), the main message, one primary button, supporting content. Use variants and surfaces, not fixed colours.
5. Write the copy: get_content_fields, then set_content with subject (under 60 characters), preheader, headings, text, button labels and alt text.
6. check_email and fix every error and warning. Then render_email with includeHtml false to confirm the size and the client report.
7. Summarise the email's structure and ask before saving it with save_template.`,
  },
  {
    name: 'make_theme',
    description: 'Create a brand theme (tokens, surfaces, variants) and try it on a draft.',
    arguments: [
      { name: 'brand', description: 'Brand name', required: true },
      { name: 'colors', description: 'Brand colours, e.g. "primary #5b21b6, accent #f59e0b"' },
      { name: 'mood', description: 'Look and feel, e.g. "calm, premium, lots of white space"' },
      { name: 'extends', description: 'Theme to build on (see list_themes)' },
      { name: 'draftId', description: 'A draft to preview the theme on' },
    ],
    build: (a) => `Create an email theme for ${a.brand}.
${a.colors ? `Colours: ${a.colors}\n` : ''}${a.mood ? `Mood: ${a.mood}\n` : ''}${a.extends ? `Build on theme: ${a.extends}\n` : ''}
Steps:
1. get_theme with themeId "base" to see every token, surface and variant you can change.
2. Write theme JSON with only what differs: tokens.color (primary, secondary, accent, text, heading, muted, link, background, surface, surfaceMuted, inverse, border), tokens.font (body, heading: full stacks ending in a web-safe font), sizes, spacing and radius if the mood needs it, dark.color for dark mode, and any element variants the brand needs (e.g. elements.button.primary, elements.row.hero).${a.extends ? ` Set extends to { themeId: "${a.extends}" }.` : ''}
3. Check contrast: text on surface and button text on button colour at least 4.5:1. Avoid rgba() for anything that matters (Outlook on Windows drops it).
4. validate_theme, then publish_theme with themeId "${(a.brand || 'brand').toLowerCase().replace(/[^a-z0-9]+/g, '-')}" and a name.
${a.draftId ? `5. set_theme on draft "${a.draftId}", then render_email (includeHtml false) and check_email to confirm it reads well, including dark mode.\n6.` : '5.'} Report the tokens you chose and ask before tagging the version "stable".`,
  },
];
