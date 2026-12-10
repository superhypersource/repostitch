import { describe, expect, it } from 'vitest';
import {
  BLOG_POSTS,
  CAREERS,
  CHANGELOG,
  FAQS,
  TEAM,
  TEMPLATE_CATEGORIES,
  TEMPLATE_GALLERY,
  TESTIMONIALS,
  getBlogPost,
} from './content';
import type { DesignPresetId } from '../types/repostitch';

const PRESETS: DesignPresetId[] = [
  'auto',
  'framer',
  'webflow',
  'obsidian',
  'crisp-saas',
  'dark-ops',
  'tactile',
];

describe('template gallery', () => {
  it('has unique ids and complete metadata', () => {
    const ids = TEMPLATE_GALLERY.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TEMPLATE_GALLERY) {
      expect(t.name.trim()).not.toBe('');
      expect(t.repos.length).toBeGreaterThan(0);
      expect(t.bootMs).toBeGreaterThan(0);
      expect(t.surfaces).toBeGreaterThan(0);
      expect(PRESETS).toContain(t.presetId);
      expect(TEMPLATE_CATEGORIES).toContain(t.category);
    }
  });

  it('keeps the featured set small', () => {
    expect(TEMPLATE_GALLERY.filter((t) => t.featured).length).toBeLessThanOrEqual(4);
  });
});

describe('marketing content integrity', () => {
  it('has unique, complete FAQ entries', () => {
    const questions = FAQS.map((f) => f.question);
    expect(new Set(questions).size).toBe(questions.length);
    for (const f of FAQS) {
      expect(f.answer.length).toBeGreaterThan(20);
      expect(['Product', 'Pricing', 'Security', 'Enterprise']).toContain(f.category);
    }
  });

  it('has testimonials and team members with names', () => {
    expect(TESTIMONIALS.length).toBeGreaterThanOrEqual(3);
    expect(TEAM.length).toBeGreaterThanOrEqual(3);
    for (const t of TESTIMONIALS) expect(t.name.trim()).not.toBe('');
    for (const m of TEAM) expect(m.role.trim()).not.toBe('');
  });

  it('ships a changelog with a 1.0.0 entry', () => {
    const latest = CHANGELOG[0];
    expect(latest.version).toBe('1.0.0');
    expect(latest.items.length).toBeGreaterThan(0);
    for (const entry of CHANGELOG) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('has unique blog slugs and career openings', () => {
    expect(new Set(BLOG_POSTS.map((p) => p.slug)).size).toBe(BLOG_POSTS.length);
    expect(new Set(CAREERS.map((c) => c.title)).size).toBe(CAREERS.length);
  });

  it('ships complete blog posts with resolvable lookups', () => {
    for (const post of BLOG_POSTS) {
      expect(post.slug).toMatch(/^[a-z0-9-]+$/);
      expect(post.title.trim()).not.toBe('');
      expect(post.excerpt.length).toBeGreaterThan(40);
      expect(post.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(post.readMinutes).toBeGreaterThan(0);
      expect(post.content.length).toBeGreaterThanOrEqual(3);
      const paragraphs = post.content.flatMap((section) => section.paragraphs);
      expect(paragraphs.length).toBeGreaterThanOrEqual(4);
      expect(paragraphs.every((p) => p.trim().length > 40)).toBe(true);
      expect(getBlogPost(post.slug)).toBe(post);
    }
    expect(getBlogPost('missing-post')).toBeUndefined();
  });
});
