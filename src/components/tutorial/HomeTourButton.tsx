"use client";

import { GuidedTour, type TourStep } from "./GuidedTour";

const HOME_TOUR_STEPS: TourStep[] = [
  {
    id: "home-welcome",
    title: "Welcome to KinWeave!",
    description:
      "Instead of typing your entire family alone, start one tree here and share a WhatsApp link so relatives can add their own branches.",
    tip: "You can skip this quick guide anytime with Skip tour or the Esc key.",
  },
  {
    id: "home-create",
    targetSelector: '[data-tour="create-form"]',
    title: "Start a Tree in 15 Seconds",
    description:
      "Enter a family tree name and your own name (gender, birth date, and photo are optional). You will instantly get WhatsApp, Viewer, and Admin links.",
  },
  {
    id: "home-dashboard",
    targetSelector: '[data-tour="dashboard-btn"]',
    title: "Keep Your Links Safe",
    description:
      "Only you (the creator) can optionally sign in here to save, rename, rotate, or recover your tree links. Family members never need an account.",
  },
  {
    id: "home-replay",
    targetSelector: '[data-tour="help-tour-btn"]',
    title: "Replay This Guide Anytime",
    description:
      "Tap the ? button up at the top whenever you want a quick refresher on where things live and how they work.",
  },
];

export function HomeTourButton() {
  return (
    <GuidedTour
      storageKey="kinweave_tour_home_v1"
      steps={HOME_TOUR_STEPS}
      triggerTitle="How KinWeave works (replay tour)"
    />
  );
}
