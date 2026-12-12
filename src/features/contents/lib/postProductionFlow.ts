import type {Content} from '../../../lib/databaseTypes.ts';
import {isCarouselContent} from './carouselSlides.ts';
import {
  CONTENT_STATUS,
  DISPLAY_STATUS,
  getDisplayStatus,
  isReadyToPublish,
  normalizeContentStatus,
} from './contentPipeline.ts';

export type PostProductionStepId = 'em_edicao' | 'editado' | 'programado' | 'publicado';

export type PostProductionContent = Pick<
  Content,
  'status' | 'edicaoConcluidaEm' | 'postedAt'
> &
  Partial<Pick<Content, 'writingMode' | 'plataformas' | 'publishDate'>>;

export interface PostProductionStep {
  id: PostProductionStepId;
  label: string;
  state: 'done' | 'current' | 'upcoming';
}

const VIDEO_STEPS: ReadonlyArray<{id: PostProductionStepId; label: string}> = [
  {id: 'em_edicao', label: 'Em edição'},
  {id: 'editado', label: 'Editado'},
  {id: 'programado', label: 'Programado'},
  {id: 'publicado', label: 'Publicado'},
];

const CAROUSEL_STEPS: ReadonlyArray<{id: PostProductionStepId; label: string}> = [
  {id: 'editado', label: 'Design pronto'},
  {id: 'programado', label: 'Programado'},
  {id: 'publicado', label: 'Publicado'},
];

export function isPostProductionMode(
  content: Pick<Content, 'status' | 'edicaoConcluidaEm' | 'postedAt'> &
    Partial<Pick<Content, 'writingMode' | 'plataformas'>>,
): boolean {
  const status = normalizeContentStatus(content.status);
  const isPosted = status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);

  if (isCarouselContent(content)) {
    return isPosted || isReadyToPublish(content);
  }

  return status === CONTENT_STATUS.EDICAO || isPosted;
}

export function getCurrentPostProductionStep(
  content: PostProductionContent,
): PostProductionStepId {
  const status = normalizeContentStatus(content.status);
  if (status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt)) {
    return 'publicado';
  }

  const displayStatus = getDisplayStatus({
    ...content,
    publishDate: content.publishDate ?? null,
  });
  if (displayStatus === DISPLAY_STATUS.PROGRAMADO) {
    return 'programado';
  }

  if (isReadyToPublish(content)) {
    return 'editado';
  }

  return 'em_edicao';
}

export function getPostProductionSteps(
  content: PostProductionContent,
): PostProductionStep[] {
  const baseSteps = isCarouselContent(content) ? CAROUSEL_STEPS : VIDEO_STEPS;
  const currentStep = getCurrentPostProductionStep(content);
  const currentIndex = baseSteps.findIndex(step => step.id === currentStep);

  return baseSteps.map((step, index) => {
    let state: PostProductionStep['state'] = 'upcoming';
    if (currentIndex >= 0) {
      if (index < currentIndex) {
        state = 'done';
      } else if (index === currentIndex) {
        state = 'current';
      }
    }
    return {
      id: step.id,
      label: step.label,
      state,
    };
  });
}

export function getDefaultPostProductionTab(
  content: PostProductionContent,
): 'gestao' | 'publicacao' {
  return getCurrentPostProductionStep(content) === 'em_edicao' ? 'gestao' : 'publicacao';
}
