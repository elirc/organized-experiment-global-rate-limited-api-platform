import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatLatency(value: number) {
  return `${value.toFixed(0)} ms`;
}

export function formatPercent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}
