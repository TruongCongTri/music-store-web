"use client";

import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { EASE } from "./motion";

/*
 * GSAP as the site uses it: its plugins registered once, and the motion profile's curves (lib/motion.ts) as named
 * eases ("energy", "ui", "text", "turn"). Import gsap from here, never from "gsap", so the eases always exist.
 */

gsap.registerPlugin(ScrollTrigger, CustomEase, SplitText, useGSAP);
for (const ease of Object.values(EASE)) CustomEase.create(ease.gsap, ease.curve);

/** True when the visitor asked for less motion: animations then jump to their end state. */
export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export { gsap, ScrollTrigger, SplitText, useGSAP };
