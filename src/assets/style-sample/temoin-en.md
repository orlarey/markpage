---
title: The page and its style
subtitle: A sample document for the style editor
author: First Last
organization: My organization
date: December 17, 2026
language: en
---

# The page

This document is a **sample**: it uses each element a style sets, so that colour, fonts, page layout and running content can be judged at a glance. Its text speaks of what it shows. It holds *italics*, **bold**, inline code such as `compileStyle()`, a [link to markpage.org](https://markpage.org) and a footnote[^colour].

A well-set page is read without being noticed. The body text carries continuous reading; its size anchors the whole typographic scale, and the headings follow from it by a constant ratio. Leading, the colour of the text and justification decide reading comfort far more than the typeface itself.

[^colour]: The *typographic colour* is the impression of density a block of text gives from a distance, when the words are no longer read.

## Proportions

Margins are not empty space: they frame the text block and give it its place on the sheet. The canon of proportions divides the page into nine bands, in height as in width; the text block takes six, the inner margin one, the outer margin two.

### Recto and verso

In duplex, pages come in pairs. The inner margin of one page meets that of its neighbour, and the two text blocks face each other across the fold. The cover stands alone, on the right; each chapter opens on a recto, even if a blank page must be left.

#### The foot margin

The page foot holds the folio and, depending on the style, the running title. It leaves enough white for the page to breathe.

| Format | Width (mm) | Height (mm) | Ratio |
|--------|-----------:|------------:|------:|
| A4     | 210        | 297         | 1.414 |
| Letter | 216        | 279         | 1.294 |
| 16:9   | 254        | 143         | 0.563 |

> Typography is the craft of arranging signs to serve the text, not to adorn it.

## Colours

A colour map starts from two families, each derived from a hue. Headings take their steps from the first, secondary elements from the second; the text stays on the grey axis.

::: note [Remember]
A colour is chosen by its role: a heading, a caption, a rule. Changing the starting hue changes the whole map at once, without undoing the relations between elements.
:::

# Forms

A technical document holds more than prose. The style also sets the look of formulas, code, tables and diagrams, and the size of their captions.

## Formulas

The mean of a sequence of values $x_1, \dots, x_n$ and its standard deviation read:

$$
\mu = \frac{1}{n}\sum_{i=1}^{n} x_i,
\qquad
\sigma = \sqrt{\frac{1}{n}\sum_{i=1}^{n} (x_i - \mu)^2}.
$$

Formulas follow the size of the body text, multiplied by the style's math scale.

## Code

```typescript "Deriving the size scale"
function deriveFontSizes(base: number, ratio: number): number[] {
  // Each heading level multiplies the previous one by the same ratio.
  return [0, 1, 2, 3, 4, 5].map((step) => base * ratio ** step);
}
```

Block code uses the style's monospaced font, at a size slightly below the body.

## Diagrams

```mermaid "From style to document"
flowchart LR
  A[Style editor] --> B[Compiled style]
  B --> C[Library]
  C --> D[Rendered document]
```

The diagram above carries a numbered caption, which the style sets like those of tables and listings.

### Lists

An ordered list:

1. choose a hue;
2. choose a page format;
3. choose a pair of typefaces.

A definition list:

Folio
: The page number, in the header or the footer.

Running title
: The title of the document or of the chapter, repeated on every page.

# Running content

**Running content** is what repeats from page to page: the folio, the document title, the chapter title, the author or the date. The style says where each one goes, in the header or the footer, left, centre or right, and differently on recto and verso.

## What repeats

On the verso one often puts the document title; on the recto, the chapter's. The folio sits on the outer side, where the thumb turns the page. A page that opens a chapter usually carries no running title.

This paragraph and the next lengthen the document so that it spans several pages: running content, chapter breaks and the place of notes are judged on a run of pages[^place].

[^place]: Depending on the style, notes go at the foot of the page, in the margin or at the end of the document.

## What is set

The style also sets how a chapter opens: on a new page, on a recto, or straight after the text. It sets section numbering, its depth and the form of the chapter number.

A good style is quiet. It is noticed when it fails: a heading too close to the text above it, a footnote too large, a folio that moves from page to page. The sample document is there to show these flaws before they reach a real document.
