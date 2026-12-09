import type {Content, Platform} from '../../../lib/databaseTypes.ts';
import {htmlToReadableText} from '../../../lib/utils.ts';
import {UserFacingError} from '../../../lib/saveFeedback.ts';
import {
  carouselExportSlides,
  carouselPlainText,
  imageRefHref,
  isCarouselContent,
  type CarouselExportSlide,
} from '../../contents/lib/carouselSlides.ts';
import {CONTENT_STATUS, normalizeContentStatus} from '../../contents/lib/contentPipeline.ts';
import { rotuloDaRef } from '../../contas/lib/contas.ts';
import { legendaEfetiva } from '../../editorial/lib/captions.ts';

export type CreationExportKind = 'idea' | 'script';

export interface CreationExportCaption {
  platform: string;
  text: string;
  hashtags: string;
}

export interface CreationExportSection {
  id: string;
  kind: CreationExportKind;
  title: string;
  body: string;
  notes: string;
  captions: CreationExportCaption[];
  /** Só no modo Carrossel: as telas, cada uma com texto e imagens. */
  slides?: CarouselExportSlide[];
}

export interface CreationExportCopy {
  title: string;
  singular: string;
  plural: string;
  /** "ideia" pede concordância no feminino ("selecionadas", "movidas"). */
  feminine: boolean;
  filenamePrefix: string;
}

function getCreationExportKind(
  content: Pick<Content, 'status'>,
): CreationExportKind {
  return normalizeContentStatus(content.status) === CONTENT_STATUS.IDEIA
    ? 'idea'
    : 'script';
}

// The notes pane saves plain text; htmlToReadableText would collapse its line breaks.
function writingNotesToText(value: string | null | undefined): string {
  const normalized = value?.trim();
  if (!normalized) return '';
  if (/<[a-z/][^>]*>/i.test(normalized)) return htmlToReadableText(normalized);
  return normalized.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
}

export function canExportCreation(
  content: Pick<Content, 'deletedAt'>,
): boolean {
  return content.deletedAt == null;
}

export function getCreationExportCopy(
  contents: readonly Pick<Content, 'status'>[],
): CreationExportCopy {
  const kinds = new Set(contents.map(getCreationExportKind));
  if (kinds.size === 1 && kinds.has('idea')) {
    return {
      title: 'Ideias',
      singular: 'ideia',
      plural: 'ideias',
      feminine: true,
      filenamePrefix: 'ideias',
    };
  }
  if (kinds.size === 1 && kinds.has('script')) {
    return {
      title: 'Roteiros',
      singular: 'roteiro',
      plural: 'roteiros',
      feminine: false,
      filenamePrefix: 'roteiros',
    };
  }
  return {
    title: 'Ideias e roteiros',
    singular: 'item',
    plural: 'itens',
    feminine: false,
    filenamePrefix: 'ideias-e-roteiros',
  };
}

export function buildCreationExportSections(
  contents: readonly Content[],
  platforms: readonly Platform[] = [],
): CreationExportSection[] {

  return contents
    .filter(canExportCreation)
    .map(content => {
      const kind = getCreationExportKind(content);
      const carousel = kind === 'script' && isCarouselContent(content) && content.carouselSlides !== undefined;
      const slides = carousel ? carouselExportSlides(content.carouselSlides) : undefined;
      const ideaBody = htmlToReadableText(content.notes).trim()
        || htmlToReadableText(content.script).trim();
      return {
        id: content.id,
        kind,
        title: content.title.trim()
          || (kind === 'idea' ? 'Ideia sem título' : 'Roteiro sem título'),
        body: kind === 'idea'
          ? ideaBody
          : carousel
            ? carouselPlainText(content.carouselSlides, {labels: true})
            : htmlToReadableText(content.script).trim(),
        ...(slides ? {slides} : {}),
        notes: writingNotesToText(content.writingNotes),
        // O texto efetivo de cada publicação, venha da legenda-base ou de versão própria.
        captions: content.plataformas
          .filter(platform => legendaEfetiva(content.legendaBase, platform).trim())
          .map(platform => ({
            platform: rotuloDaRef(platform.platformId, platforms),
            text: htmlToReadableText(legendaEfetiva(content.legendaBase, platform)).trim(),
            hashtags: platform.hashtags.trim(),
          })),
      };
    });
}

function paragraphsFromText(
  text: string,
  Paragraph: typeof import('docx').Paragraph,
  TextRun: typeof import('docx').TextRun,
) {
  return text
    .split(/\n{2,}/)
    .map(block => block.trim())
    .filter(Boolean)
    .map(block => {
      const lines = block.split('\n');
      const children = lines.flatMap((line, index) => [
        ...(index > 0 ? [new TextRun({break: 1})] : []),
        new TextRun({text: line}),
      ]);
      return new Paragraph({
        children,
        spacing: {after: 180, line: 300},
        widowControl: true,
      });
    });
}

export async function createCreationsDocxBlob(
  contents: readonly Content[],
  platforms: readonly Platform[] = [],
): Promise<Blob> {
  const sections = buildCreationExportSections(contents, platforms);
  if (sections.length === 0) {
    throw new UserFacingError('Nenhum roteiro disponível para exportar.');
  }
  const exportCopy = getCreationExportCopy(contents);

  const {
    Document,
    ExternalHyperlink,
    HeadingLevel,
    Packer,
    Paragraph,
    TextRun,
  } = await import('docx');

  const documentChildren = [
    new Paragraph({
      children: [
        new TextRun({
          text: exportCopy.title,
          bold: true,
          color: '111827',
          font: 'Arial',
          size: 52,
        }),
      ],
      spacing: {after: 120},
      widowControl: true,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${sections.length} ${sections.length === 1 ? exportCopy.singular : exportCopy.plural}`,
          color: '6B7280',
          font: 'Arial',
          size: 20,
        }),
      ],
      spacing: {after: 360},
      widowControl: true,
    }),
  ];

  const subheading = (text: string) => new Paragraph({
    text,
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    widowControl: true,
  });

  sections.forEach((section) => {
    documentChildren.push(
      new Paragraph({
        text: section.title,
        heading: HeadingLevel.HEADING_1,
        // Keep all exported items flowing in the same document to save space.
        // The previous behavior forced each item to start on a new page.
        pageBreakBefore: false,
        keepNext: true,
        widowControl: true,
      }),
    );

    const bodyLabel = section.kind === 'idea' ? 'Ideia' : 'Roteiro';

    if (section.slides && section.slides.length > 0) {
      documentChildren.push(subheading('Carrossel'));
      section.slides.forEach(slide => {
        documentChildren.push(
          new Paragraph({
            text: slide.label,
            heading: HeadingLevel.HEADING_3,
            keepNext: true,
            widowControl: true,
          }),
          ...paragraphsFromText(slide.text, Paragraph, TextRun),
        );
        slide.images.forEach(image => {
          const href = imageRefHref(image);
          documentChildren.push(
            new Paragraph({
              children: [
                new TextRun({text: 'Imagem: ', color: '4B5563', bold: true}),
                href
                  ? new ExternalHyperlink({
                    link: href,
                    children: [new TextRun({text: image, color: '1D4ED8', underline: {}})],
                  })
                  : new TextRun({text: image, color: '4B5563'}),
              ],
              spacing: {after: 120, line: 276},
              widowControl: true,
            }),
          );
        });
      });
      if (section.notes) {
        documentChildren.push(
          subheading('Notas'),
          ...paragraphsFromText(section.notes, Paragraph, TextRun),
        );
      }
    } else if (section.body || section.notes) {
      if (section.body) {
        documentChildren.push(
          subheading(bodyLabel),
          ...paragraphsFromText(section.body, Paragraph, TextRun),
        );
      }
      if (section.notes) {
        documentChildren.push(
          subheading('Notas'),
          ...paragraphsFromText(section.notes, Paragraph, TextRun),
        );
      }
    } else {
      documentChildren.push(subheading(bodyLabel));
      documentChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: section.kind === 'idea'
                ? 'Sem descrição preenchida.'
                : 'Sem roteiro preenchido.',
              color: '6B7280',
              italics: true,
            }),
          ],
          spacing: {after: 240},
          widowControl: true,
        }),
      );
    }

    if (section.captions.length > 0) {
      documentChildren.push(
        new Paragraph({
          text: 'Legendas',
          heading: HeadingLevel.HEADING_2,
          keepNext: true,
          widowControl: true,
        }),
      );

      section.captions.forEach(caption => {
        documentChildren.push(
          new Paragraph({
            text: caption.platform,
            heading: HeadingLevel.HEADING_3,
            keepNext: true,
            widowControl: true,
          }),
          ...paragraphsFromText(caption.text, Paragraph, TextRun),
        );
        if (caption.hashtags) {
          documentChildren.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: caption.hashtags,
                  color: '4B5563',
                  italics: true,
                }),
              ],
              spacing: {after: 180, line: 276},
              widowControl: true,
            }),
          );
        }
      });
    }
  });

  const document = new Document({
    creator: 'Content OS',
    title: exportCopy.title,
    subject: `Exportação do Content OS: ${exportCopy.title}`,
    description: 'Ideias, roteiros, notas e respectivas legendas.',
    styles: {
      default: {
        document: {
          run: {
            color: '1F2937',
            font: 'Arial',
            size: 22,
          },
          paragraph: {
            spacing: {after: 180, line: 300},
          },
        },
      },
      paragraphStyles: [
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: {
            bold: true,
            color: '111827',
            font: 'Arial',
            size: 34,
          },
          paragraph: {
            keepNext: true,
            outlineLevel: 0,
            spacing: {before: 240, after: 180},
          },
        },
        {
          id: 'Heading2',
          name: 'Heading 2',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: {
            bold: true,
            color: '374151',
            font: 'Arial',
            size: 26,
          },
          paragraph: {
            keepNext: true,
            outlineLevel: 1,
            spacing: {before: 240, after: 120},
          },
        },
        {
          id: 'Heading3',
          name: 'Heading 3',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: {
            bold: true,
            color: '4B5563',
            font: 'Arial',
            size: 22,
          },
          paragraph: {
            keepNext: true,
            outlineLevel: 2,
            spacing: {before: 180, after: 80},
          },
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440,
              right: 1440,
              bottom: 1440,
              left: 1440,
            },
          },
        },
        children: documentChildren,
      },
    ],
  });

  return Packer.toBlob(document);
}

export async function downloadCreationsDocx(
  contents: readonly Content[],
  platforms: readonly Platform[] = [],
  now = new Date(),
): Promise<void> {
  const blob = await createCreationsDocxBlob(contents, platforms);
  const exportCopy = getCreationExportCopy(contents);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const date = now.toISOString().slice(0, 10);
  anchor.href = url;
  anchor.download = `${exportCopy.filenamePrefix}-${date}.docx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
