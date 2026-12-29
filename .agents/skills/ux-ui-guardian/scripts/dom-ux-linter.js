(() => {
  const seen = new Set();
  const issues = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isMobile = vw <= 768;
  const isRTL =
    getComputedStyle(document.documentElement).direction === 'rtl' ||
    getComputedStyle(document.body).direction === 'rtl';

  const selectorOf = (el) => {
    if (!el || el === document.body) return 'body';
    if (el.id) return `#${el.id}`;
    const parts = [];
    let cur = el;
    while (cur && cur !== document.body && parts.length < 3) {
      let tag = cur.tagName.toLowerCase();
      const cls = [...(cur.classList || [])].slice(0, 2).join('.');
      if (cls) tag += `.${cls}`;
      parts.unshift(tag);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };

  const report = (rule, el, msg) => {
    const target = selectorOf(el);
    const key = `${rule}|${target}|${msg}`;
    if (!seen.has(key) && issues.length < 60) {
      seen.add(key);
      issues.push({ rule, target, msg });
    }
  };

  const overlaps = (a, b) =>
    !(a.right <= b.left + 2 || a.left >= b.right - 2 || a.bottom <= b.top + 2 || a.top >= b.bottom - 2);

  const isVisible = (el) => {
    if (!el || !el.getBoundingClientRect) return false;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity) > 0.05 && r.width > 0 && r.height > 0;
  };

  const isSrOnly = (el) => {
    if (!el || !el.getBoundingClientRect) return false;
    if (el.matches('.sr-only, .ee-sr-only, [class*="sr-only"]') || el.closest('.sr-only, .ee-sr-only, [class*="sr-only"]')) {
      return true;
    }
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width <= 2 && r.height <= 2) return true;
    if (s.clipPath && s.clipPath !== 'none') return true;
    if (s.clip && s.clip !== 'auto' && /rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)/.test(s.clip)) return true;
    return false;
  };

  const hasVisibleBorder = (s) =>
    parseFloat(s.borderTopWidth) >= 1 && s.borderTopStyle !== 'none' && s.borderTopColor !== 'rgba(0, 0, 0, 0)';

  const hasNonTransparentBg = (s) =>
    (s.backgroundColor && s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent') ||
    (s.backgroundImage && s.backgroundImage !== 'none');

  const isGlobalHeader = (el) => {
    const hdr = el && el.closest('header, [role="banner"]');
    return !!hdr && !hdr.closest('main, [role="main"], article, section');
  };

  const isButtonStyledLink = (el) => {
    if (!el.matches('a[href]')) return false;
    if (el.closest('nav, footer, [role="navigation"], [aria-label*="breadcrumb" i], .breadcrumb, .breadcrumbs, [role="menu"], [role="listbox"], table, [role="grid"]') || isGlobalHeader(el)) {
      return false;
    }
    const ar = el.getBoundingClientRect();
    if (ar.height > 72) return false;
    const ls = getComputedStyle(el);
    const padX = (parseFloat(ls.paddingLeft) || 0) + (parseFloat(ls.paddingRight) || 0);
    const padY = (parseFloat(ls.paddingTop) || 0) + (parseFloat(ls.paddingBottom) || 0);
    const hasVisualBox = hasVisibleBorder(ls) || hasNonTransparentBg(ls);
    return hasVisualBox && padX >= 14 && padY >= 6;
  };

  const isPillOrButtonItem = (el) => {
    if (!el.matches('button, a[role="button"], [role="tab"], [role="radio"], a[href]')) return false;
    if (el.matches('a[href]') && !el.matches('a[role="button"], [role="tab"], [role="radio"]') && !isButtonStyledLink(el)) return false;
    if (el.matches('[role="menuitem"], [role="option"], [role="switch"], [role="checkbox"]')) return false;
    if (el.querySelector('img, video, canvas')) return false;
    if (el.getBoundingClientRect().height > 68) return false;
    const txt = (el.textContent || '').trim();
    return !/^\d+$/.test(txt); // exclude numeric pagination / calendar cells
  };

  const extractDirectPillControls = (el, kids) => {
    const out = [];
    kids.forEach((k) => {
      if (isPillOrButtonItem(k)) {
        out.push(k);
      } else if (k.tagName === 'LI') {
        const liKids = [...k.children].filter(
          (c) => isVisible(c) && getComputedStyle(c).position !== 'absolute' && getComputedStyle(c).position !== 'fixed'
        );
        if (liKids.length === 1 && isPillOrButtonItem(liKids[0])) {
          out.push(liKids[0]);
        }
      }
    });
    return out;
  };

  const isActionControl = (el) => isPillOrButtonItem(el);

  // 1. Horizontal Viewport Overflow (GEO-03)
  if (document.documentElement.scrollWidth > vw + 2) {
    report('GEO-03', document.documentElement, `Document horizontal overflow (${document.documentElement.scrollWidth}px > ${vw}px).`);
  }

  // 2. Stacked Bottom Bars, Colliding Fixed Overlays & Scroll-End Obstruction (SHELL-01, SHELL-02, SHELL-04)
  const fixedBottom = [...document.querySelectorAll('*')].filter((el) => {
    if (!isVisible(el)) return false;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return (
      (s.position === 'fixed' && r.top > vh * 0.55) ||
      (s.position === 'sticky' && r.bottom >= vh - 8 && r.height <= 120 && r.width >= vw * 0.35)
    );
  });

  if (fixedBottom.length > 2) {
    report('SHELL-01/02', fixedBottom[0], `Detected ${fixedBottom.length} fixed/sticky bottom layers. Consolidate stacked navbars or duplicate FABs.`);
  }

  for (let i = 0; i < fixedBottom.length; i++) {
    for (let j = i + 1; j < fixedBottom.length; j++) {
      if (!fixedBottom[i].contains(fixedBottom[j]) && !fixedBottom[j].contains(fixedBottom[i])) {
        if (overlaps(fixedBottom[i].getBoundingClientRect(), fixedBottom[j].getBoundingClientRect())) {
          report('SHELL-01/02', fixedBottom[j], `Physical collision with fixed layer "${selectorOf(fixedBottom[i])}".`);
        }
      }
    }
  }

  let highestBottomChromeTop = vh;
  if (fixedBottom.length > 0) {
    const bottomTops = [];
    fixedBottom.forEach((el) => {
      bottomTops.push(el.getBoundingClientRect().top);
      el.querySelectorAll('*').forEach((desc) => {
        if (!isVisible(desc)) return;
        const dr = desc.getBoundingClientRect();
        if (dr.bottom > vh * 0.55) {
          bottomTops.push(dr.top);
        }
      });
    });
    highestBottomChromeTop = Math.min(...bottomTops);
    const bottomOverlayHeight = vh - highestBottomChromeTop;
    const mainEl = document.querySelector('main, [role="main"]') || document.body;
    const mainPadBottom = parseFloat(getComputedStyle(mainEl).paddingBottom) || 0;
    if (document.documentElement.scrollHeight > vh + 20 && mainPadBottom < bottomOverlayHeight) {
      report('SHELL-04', mainEl, `Insufficient bottom scroll clearance (${Math.round(mainPadBottom)}px < ${Math.round(bottomOverlayHeight)}px fixed bottom chrome, including protruding controls).`);
    }
  }

  // 3. Top Header Collisions, Viewport Bleed & Missing Ellipsis (SHELL-03)
  const header =
    document.querySelector('header[role="banner"], .ee-crm-topbar, .ee-header, header.header') ||
    document.querySelector('header, [role="banner"]');
  if (header && isVisible(header)) {
    const items = [...header.children].filter((el) => isVisible(el) && !isSrOnly(el));
    for (let i = 0; i < items.length; i++) {
      const r1 = items[i].getBoundingClientRect();
      if (r1.left < -2 || r1.right > vw + 2) {
        report('SHELL-03', items[i], 'Header child bleeds outside viewport.');
      }
      for (let j = i + 1; j < items.length; j++) {
        if (overlaps(r1, items[j].getBoundingClientRect())) {
          report('SHELL-03', items[j], `Header element overlaps sibling "${selectorOf(items[i])}".`);
        }
      }
    }
  }

  document.querySelectorAll('header[role="banner"], .ee-crm-topbar, .ee-header, header.header').forEach((bar) => {
    if (!isVisible(bar) || bar.getBoundingClientRect().top > vh * 0.35) return;
    bar.querySelectorAll('span, p, div, a, h1, h2, h3, label').forEach((lbl) => {
      if (!isVisible(lbl) || isSrOnly(lbl)) return;
      if (!(lbl.textContent || '').trim()) return;
      if (lbl.clientWidth <= 0 || lbl.clientHeight > 48) return;
      const ls = getComputedStyle(lbl);
      const clipsX = ls.overflowX === 'hidden' || ls.overflow === 'hidden';
      if (clipsX && ls.textOverflow !== 'ellipsis' && lbl.scrollWidth > lbl.clientWidth + 3) {
        const hasChildBlocks = [...lbl.children].some((c) => {
          const cs = getComputedStyle(c);
          return cs.display === 'block' || cs.display === 'flex' || cs.display === 'grid';
        });
        if (!hasChildBlocks) {
          report('SHELL-03', lbl, `Topbar label clipped without ellipsis (${lbl.scrollWidth}px > ${lbl.clientWidth}px); add min-width: 0 and text-overflow: ellipsis.`);
        }
      }
    });
  });

  // 3b. Duplicate Stacked Page Headers (SHELL-05)
  const shellMainRoot = document.querySelector('main, [role="main"]') || document.body;
  const pageHeadings = [...shellMainRoot.querySelectorAll('h1, [class*="subpage-hero"] h1, [class*="subpage-hero"] h2, [class*="page-hero"] h1, [class*="page-hero"] h2, [class*="hero__title"]')].filter((h) => {
    if (!isVisible(h)) return false;
    if (h.closest('nav, aside, dialog, [role="dialog"], [role="alertdialog"], table, [role="grid"], .ee-ed-kanban, .ee-ed-list, article, [data-stepper]')) return false;
    const hs = getComputedStyle(h);
    const hr = h.getBoundingClientRect();
    return parseFloat(hs.fontSize) >= 18 && hr.top >= -10 && hr.top < 520;
  });
  const topVisibleH1s = pageHeadings.filter((h) => h.tagName === 'H1');
  if (topVisibleH1s.length > 1) {
    report('SHELL-05', topVisibleH1s[1], `Detected ${topVisibleH1s.length} visible page <h1> titles stacked in the top viewport; unify into a single page header.`);
  } else {
    const heroHeading = pageHeadings.find((h) => h.closest('[class*="subpage-hero"], [class*="page-hero"]'));
    if (heroHeading) {
      const heroContainer = heroHeading.closest('[class*="subpage-hero"], [class*="page-hero"]');
      const hr1 = heroHeading.getBoundingClientRect();
      const stackedHeaderHeading = [...shellMainRoot.querySelectorAll('h1, header h1, header h2')].find((other) => {
        if (other === heroHeading || !isVisible(other)) return false;
        if (heroContainer && heroContainer.contains(other)) return false;
        if (other.closest('nav, aside, dialog, [role="dialog"], .ee-ed-kanban, .ee-ed-list')) return false;
        if (parseFloat(getComputedStyle(other).fontSize) < 18) return false;
        const hr2 = other.getBoundingClientRect();
        return hr2.top - hr1.bottom >= 0 && hr2.top - hr1.bottom <= 220;
      });
      if (stackedHeaderHeading) {
        report('SHELL-05', stackedHeaderHeading, 'Duplicate stacked page heading directly below shell subpage hero; unify shell banner and page title.');
      }
    }
  }

  // 4. Container Geometry, Action Button Sprawl, Clipping, Orphaned Rows, Card Parity & RTL Alignment (IA, GEO, BIDI)
  const compactSprawlReported = new Set();
  const containers = [...document.querySelectorAll('div, section, article, nav, aside, ul, header')];

  containers.forEach((el) => {
    if (!isVisible(el)) return;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();

    // GEO-01: Pill border-radius on multi-row non-square container
    if (parseFloat(s.borderTopLeftRadius) >= 900 && r.height > 60 && Math.abs(r.width - r.height) > 12) {
      report('GEO-01', el, `Pill border-radius applied to multi-row container (${Math.round(r.width)}x${Math.round(r.height)}px).`);
    }

    // GEO-02: >= 3 nested bordered boxes
    if (hasVisibleBorder(s)) {
      let ancestors = 0;
      let p = el.parentElement;
      while (p && p !== document.body) {
        if (hasVisibleBorder(getComputedStyle(p))) ancestors++;
        p = p.parentElement;
      }
      if (ancestors >= 2) {
        report('GEO-02', el, 'Excessive "box-in-box" nesting (>= 3 concentric bordered containers).');
      }
    }

    // GEO-03: Clipped interactive child inside non-scrollable overflow:hidden parent
    if (s.overflowX === 'hidden' || s.overflow === 'hidden') {
      el.querySelectorAll('button, a, [role="tab"], input, select').forEach((ctrl) => {
        if (!isVisible(ctrl)) return;
        const cr = ctrl.getBoundingClientRect();
        if (cr.left < r.left - 2 || cr.right > r.right + 2) {
          report('GEO-03', ctrl, 'Interactive control clipped by parent overflow:hidden.');
        }
      });
    }

    // GEO-03: Horizontal scroll tab strips (<= 4 tabs) overflowing on mobile
    if (isMobile && ['auto', 'scroll'].includes(s.overflowX)) {
      const tabs = [...el.querySelectorAll('[role="tab"]')].filter(isVisible);
      const isTablist = el.matches('[role="tablist"]') || tabs.length >= 2;
      const stripTabs = tabs.length >= 2 ? tabs : [...el.children].filter((k) => isVisible(k) && k.matches('button, a[href]'));
      if (isTablist && stripTabs.length >= 2 && stripTabs.length <= 4 && el.scrollWidth > el.clientWidth + 8) {
        report('GEO-03', el, `Tab strip with ${stripTabs.length} tabs overflows horizontally on mobile (${el.scrollWidth}px > ${el.clientWidth}px); use equal-fraction grid or concise labels.`);
      }
    }

    // Direct visible in-flow children
    const kids = [...el.children].filter(
      (k) => isVisible(k) && getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).position !== 'fixed'
    );

    // IA-02: Button/Pill/Tab Sprawl (> 2 siblings must collapse into a single Dropdown Button on mobile & desktop)
    if (!isGlobalHeader(el) && !el.closest('nav, footer, [role="navigation"], [role="menu"], [role="listbox"], [role="grid"], table, details, ol.ee-studio-steps, [data-stepper], [data-visual-picker], [aria-label*="breadcrumb" i], .breadcrumb, .breadcrumbs')) {
      const pillControls = extractDirectPillControls(el, kids);
      if (pillControls.length > 2) {
        report(
          'IA-02',
          el,
          `Button/pill list sprawl: ${pillControls.length} buttons/pills exposed (max 2). Replace any >2 button/pill/filter/tab list with a single Dropdown button displaying the active selection.`
        );
      }
    }

    if (kids.length >= 2 && r.width >= 200) {
      const rows = [];
      kids.forEach((k) => {
        const kr = k.getBoundingClientRect();
        const row = rows.find((rw) => Math.abs(rw.top - kr.top) < 12);
        if (row) {
          row.items.push({ el: k, rect: kr });
          row.left = Math.min(row.left, kr.left);
          row.right = Math.max(row.right, kr.right);
        } else {
          rows.push({ top: kr.top, left: kr.left, right: kr.right, items: [{ el: k, rect: kr }] });
        }
      });

      // GEO-05: Unequal sibling card heights within the same multi-column row
      rows.forEach((rw) => {
        if (rw.items.length >= 2) {
          const borderedCards = rw.items.filter((it) => hasVisibleBorder(getComputedStyle(it.el)) && it.rect.height > 72);
          if (borderedCards.length >= 2) {
            const heights = borderedCards.map((c) => c.rect.height);
            if (Math.max(...heights) - Math.min(...heights) > 16) {
              report('GEO-05', el, 'Unequal sibling card heights in multi-column row; stretch cards to equal height.');
            }
          }
        }
      });

      if (rows.length >= 2) {
        // GEO-04: Orphaned small utility/icon button on the final row
        const lastRow = rows[rows.length - 1];
        const lastItem = lastRow.items[0];
        const lastW = lastRow.right - lastRow.left;
        if (
          lastRow.items.length === 1 &&
          lastItem.el.matches('button, a, [role="button"]') &&
          lastW <= 56 &&
          lastW < r.width * 0.25
        ) {
          report('GEO-04', lastItem.el, 'Orphaned small utility/icon button stranded alone on a new row.');
        }

        // GEO-04: Asymmetric multi-row wrap (e.g. 2+1+1 stepper/pill wrap)
        if (
          rows.length >= 3 &&
          kids.length >= 3 &&
          kids.length <= 6 &&
          (s.display.includes('flex') || s.display.includes('grid')) &&
          rows[0].items.length >= 2 &&
          rows.slice(1).every((rw) => rw.items.length === 1) &&
          (kids.every((k) => k.matches('button, a, li, [role="tab"], [role="listitem"]') || k.getBoundingClientRect().height <= 80) ||
            rows.slice(1).some((rw) => rw.right - rw.left < r.width * 0.8))
        ) {
          report('GEO-04', el, `Asymmetric ${rows.map((rw) => rw.items.length).join('+')} multi-row wrap; align steps/items in a balanced grid or compact single row.`);
        }

        // BIDI-01: Reverse-edge hugging (mistaken justify-end / items-end in RTL)
        const allHugInlineEnd = rows.every((rw) => {
          const startGap = isRTL ? r.right - rw.right : rw.left - r.left;
          const endGap = isRTL ? rw.left - r.left : r.right - rw.right;
          return endGap <= 28 && startGap > r.width * 0.22;
        });
        if (allHugInlineEnd) {
          report('BIDI-01', el, 'Multi-row group hugs inline-end while leaving >22% dead space on reading-start edge (check mistaken justify-end/items-end in RTL).');
        }
      }
    }
  });

  // IA-02 (bottom-up compact toolbar/header card nested action button check)
  const isInsideRepeatingItem = (btn, rootEl) => {
    let cur = btn.parentElement;
    while (cur && cur !== rootEl) {
      if (cur.matches('li, article, [role="listitem"], .ee-check-item')) return true;
      const parent = cur.parentElement;
      if (parent) {
        const pkids = [...parent.children].filter(
          (k) => isVisible(k) && getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).position !== 'fixed'
        );
        if (pkids.length >= 2) {
          const ps = getComputedStyle(parent);
          const isGridOrList = ps.display.includes('grid') || parent.matches('ul, ol, [role="list"]');
          const itemSiblings = pkids.filter((k) => {
            const ks = getComputedStyle(k);
            const isCardBox =
              hasVisibleBorder(ks) ||
              hasNonTransparentBg(ks) ||
              (ks.boxShadow && ks.boxShadow !== 'none') ||
              isGridOrList;
            const kBtns = [...k.querySelectorAll('button, a[role="button"], a[href]')].filter(
              (kb) => isVisible(kb) && !kb.closest('[role="menu"], [role="listbox"], [role="tablist"], [role="radiogroup"], details') && isActionControl(kb)
            );
            if (kBtns.length < 1 || kBtns.length > 4) return false;
            if (isCardBox) return true;
            const sharesClass =
              cur.classList &&
              cur.classList.length > 0 &&
              [...cur.classList].some((c) => k.classList && k.classList.contains(c));
            if (!sharesClass) return false;
            const btnTxtLen = kBtns.reduce((sum, kb) => sum + (kb.textContent || '').trim().length, 0);
            return (k.textContent || '').trim().length > btnTxtLen + 2;
          });
          if (itemSiblings.length >= 2 && itemSiblings.includes(cur)) {
            return true;
          }
        }
      }
      cur = cur.parentElement;
    }
    return false;
  };

  for (let i = containers.length - 1; i >= 0; i--) {
    const el = containers[i];
    if (!isVisible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height > 360 || r.height < 24 || r.width < 180) continue;
    if (isGlobalHeader(el) || el.matches('nav, footer, form, table, details, [data-accordion], ul, ol, [role="list"], [role="listbox"], [data-stepper], [data-visual-picker]')) continue;
    if (el.closest('nav, footer, form, table, details, [role="navigation"], [role="menu"], [role="grid"], [role="dialog"], [role="alertdialog"], [data-stepper], [data-visual-picker], [aria-label*="breadcrumb" i], .breadcrumb, .breadcrumbs')) continue;
    if (el.querySelector('form, table, [role="grid"]')) continue;
    if (el.querySelectorAll('img, video').length >= 3) continue;
    const nestedActionBtns = [...el.querySelectorAll('button, a[role="button"], [role="tab"], [role="radio"], a[href]')].filter((b) => {
      if (!isVisible(b)) return false;
      if (b.closest('[role="menu"], [role="listbox"], details')) return false;
      if (!isActionControl(b)) return false;
      return !isInsideRepeatingItem(b, el);
    });
    const maxNested = isMobile ? 2 : 3;
    if (nestedActionBtns.length > maxNested) {
      const alreadyReportedChild = [...compactSprawlReported].some((child) => el.contains(child));
      if (!alreadyReportedChild) {
        compactSprawlReported.add(el);
        report(
          'IA-02',
          el,
          `Toolbar/header card exposes ${nestedActionBtns.length} nested buttons/pills (max ${maxNested} on ${isMobile ? 'mobile' : 'desktop'}). Replace with a single Dropdown button or group secondary actions into an "Actions" dropdown.`
        );
      }
    }
  }

  // GEO-04: Misplaced inline dismiss "X" button beside wider labeled CTA buttons
  document.querySelectorAll('button, [role="button"]').forEach((btn) => {
    if (!isVisible(btn)) return;
    if (btn.closest('dialog, [role="dialog"], [role="alertdialog"], nav, header, table')) return;
    const br = btn.getBoundingClientRect();
    if (br.width > 48 || br.height > 48) return;
    const txt = (btn.textContent || '').trim();
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''}`.trim();
    const isDismissBtn =
      /^[×✕✖✗x]$/i.test(txt) ||
      (/^(?:close|dismiss|סגור|סגירה)(?:\s|$)/i.test(label) && !btn.querySelector('[class*="bookmark"]')) ||
      (txt === '' && !!btn.querySelector('svg') && /(close|dismiss|סגור|סגירה)/i.test(`${btn.getAttribute('title') || ''} ${btn.className || ''}`));
    if (!isDismissBtn) return;

    const banner = btn.closest('section, article, aside, [role="alert"], [role="status"], div[class*="banner" i], div[class*="alert" i], div[class*="notice" i], div[class*="card" i]') || btn.parentElement;
    if (!banner || !isVisible(banner)) return;
    const bannerRect = banner.getBoundingClientRect();
    if (bannerRect.height > 360) return;

    const bs = getComputedStyle(btn);
    const isCornerAnchored =
      bs.position === 'absolute' &&
      br.top - bannerRect.top <= 24 &&
      (br.left - bannerRect.left <= 28 || bannerRect.right - br.right <= 28);
    if (isCornerAnchored) return;

    const sameRowCta = [...banner.querySelectorAll('button, a[href], [role="button"]')].some((other) => {
      if (other === btn || !isVisible(other)) return false;
      const or = other.getBoundingClientRect();
      if (or.width <= 72 || !(other.textContent || '').trim()) return false;
      const cy1 = br.top + br.height / 2;
      const cy2 = or.top + or.height / 2;
      return Math.abs(cy1 - cy2) < 20;
    });
    if (sameRowCta) {
      report('GEO-04', btn, 'Dismiss "X" button sits inline beside CTA buttons instead of corner-anchored (position: absolute; inset-block-start; inset-inline-end).');
    }
  });

  // 5. Responsive Data Tables on Mobile (DATA-01)
  if (isMobile) {
    document.querySelectorAll('table').forEach((tbl) => {
      if (!isVisible(tbl)) return;
      const tr = tbl.getBoundingClientRect();
      const scrollWrap = tbl.closest('div, section');
      const canScrollX = scrollWrap && ['auto', 'scroll'].includes(getComputedStyle(scrollWrap).overflowX);
      const thCount = tbl.querySelectorAll('thead th').length || tbl.querySelector('tr')?.children.length || 0;
      if (tr.width > vw + 2 && !canScrollX) {
        report('DATA-01', tbl, 'Table overflows mobile viewport without an overflow-x:auto wrapper.');
      } else if (thCount >= 5 && !canScrollX && tr.width <= vw) {
        report('DATA-01', tbl, `${thCount}-column table squeezed into ${Math.round(tr.width)}px mobile width; convert to mobile cards or horizontal scroll.`);
      }
    });
  }

  // 6. Forms: iOS Auto-Zoom Trap, Missing Labels & Placeholder Clipping (FORM-01, FORM-02, GEO-03)
  const measureCtx = document.createElement('canvas').getContext('2d');
  document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea').forEach((inp) => {
    if (!isVisible(inp)) return;
    const s = getComputedStyle(inp);
    if (isMobile && parseFloat(s.fontSize) < 16) {
      report('FORM-01', inp, `Mobile input font-size is ${s.fontSize} (< 16px), triggering forced iOS Safari viewport zoom.`);
    }
    const hasLabel =
      (inp.id && document.querySelector(`label[for="${CSS.escape(inp.id)}"]`)) ||
      inp.closest('label') ||
      inp.getAttribute('aria-label') ||
      inp.getAttribute('aria-labelledby');
    if (!hasLabel) {
      report('FORM-02', inp, 'Form field lacks a persistent <label> or aria-label (placeholder alone is invalid).');
    }

    if (measureCtx && inp.matches('input') && inp.clientWidth > 20) {
      const ph = (inp.getAttribute('placeholder') || '').trim();
      if (ph && !['date', 'time', 'datetime-local', 'month', 'week', 'color', 'range', 'file'].includes(inp.type)) {
        measureCtx.font = s.font || `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const textW = measureCtx.measureText(ph).width;
        const padL = parseFloat(s.paddingLeft) || 0;
        const padR = parseFloat(s.paddingRight) || 0;
        const ir = inp.getBoundingClientRect();
        let extraIconClearance = 0;
        if (inp.parentElement) {
          [...inp.parentElement.children].forEach((sib) => {
            if (sib === inp || !isVisible(sib)) return;
            const ss = getComputedStyle(sib);
            if (ss.position === 'absolute') {
              const sr = sib.getBoundingClientRect();
              if (overlaps(ir, sr)) {
                const sibSpace = sr.width + 8;
                const nearLeft = sr.left - ir.left < ir.width * 0.3;
                const coveredPad = nearLeft ? padL : padR;
                if (sibSpace > coveredPad) {
                  extraIconClearance += sibSpace - coveredPad;
                }
              }
            }
          });
        }
        const availW = inp.clientWidth - padL - padR - extraIconClearance;
        if (availW > 0 && textW - availW > 6) {
          report('GEO-03', inp, `Input placeholder "${ph}" clips by ${Math.round(textW - availW)}px inside ${Math.round(inp.clientWidth)}px field.`);
        }
      }
    }
  });

  // 7. Modals, Dialogs & Dropdown Menus: Stacked Modals & Viewport Bleed (OVERLAY-01, OVERLAY-02, OVERLAY-03)
  const openDialogs = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].filter(isVisible);
  if (openDialogs.length > 1) {
    report('OVERLAY-01', openDialogs[openDialogs.length - 1], `Detected ${openDialogs.length} simultaneously open dialogs (stacked modals forbidden).`);
  }
  openDialogs.forEach((dlg) => {
    const dr = dlg.getBoundingClientRect();
    if (dr.height > vh + 2 || dr.bottom > vh + 2 || dr.top < -2) {
      report('OVERLAY-02', dlg, 'Dialog exceeds viewport height; constrain max-height (<= 90dvh) with internal body scroll.');
    }
  });
  document.querySelectorAll('[role="menu"], [role="listbox"]').forEach((menu) => {
    if (!isVisible(menu)) return;
    const mr = menu.getBoundingClientRect();
    if (mr.left < 4 || mr.right > vw - 4 || mr.bottom > vh - 4) {
      report('OVERLAY-03', menu, `Open Actions dropdown/listbox bleeds outside safe viewport bounds (${Math.round(mr.left)}px..${Math.round(mr.right)}px). Anchor logically with inset-inline-end: 0.`);
    }
  });

  // 8. Typography & Anti-AI-Slop Craft Checks (CRAFT-01, CRAFT-02)
  document.querySelectorAll('p').forEach((p) => {
    if (!isVisible(p)) return;
    const s = getComputedStyle(p);
    const pr = p.getBoundingClientRect();
    const lineH = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.5;
    if (s.textAlign === 'center' && pr.height > lineH * 3.3 && (p.textContent || '').trim().length > 110) {
      report('CRAFT-02', p, 'Multi-line body paragraph (>3 lines) uses text-align:center; align body prose to start.');
    }
  });

  // 9. Global RTL Direction, Inherited text-align:left & BiDi Numeric Isolation (BIDI-01, BIDI-02, GEO-03)
  document.querySelectorAll('[dir]').forEach((el) => {
    const rawDir = (el.getAttribute('dir') || '').trim().toLowerCase();
    if (rawDir && !['rtl', 'ltr', 'auto'].includes(rawDir)) {
      report('BIDI-01', el, `Malformed dir="${rawDir.slice(0, 40)}" attribute; expected "rtl", "ltr", or "auto".`);
    }
  });

  const allBodyText = document.body.innerText || '';
  const rtlCharCount = (allBodyText.match(/[\u0590-\u05FF\u0600-\u06FF]/g) || []).length;
  const ltrCharCount = (allBodyText.match(/[A-Za-z]/g) || []).length;
  if (rtlCharCount >= 20 && rtlCharCount / Math.max(1, rtlCharCount + ltrCharCount) > 0.4 && getComputedStyle(document.documentElement).direction !== 'rtl') {
    report('BIDI-01', document.documentElement, 'Document contains predominantly RTL text while <html> computes to direction: ltr.');
  }

  document.querySelectorAll('h1, h2, h3, h4, p, strong, span, label, li, td, th, div').forEach((el) => {
    if (!isVisible(el)) return;
    if (el.closest('[dir="ltr"], bdi, code, pre, input, select, textarea, button, a, svg, .ee-num, .ee-ltr-num')) return;
    const hasDirectRtlText = [...el.childNodes].some((n) => n.nodeType === 3 && /[\u0590-\u05FF\u0600-\u06FF]/.test(n.nodeValue || ''));
    if (!hasDirectRtlText) return;
    const es = getComputedStyle(el);
    const er = el.getBoundingClientRect();
    if (es.direction === 'rtl' && es.textAlign === 'left' && er.width >= 120) {
      report('BIDI-01', el, 'RTL Hebrew text block computes to text-align: left; set text-align: start on [dir="rtl"] roots.');
    }
  });

  if (isRTL) {
    if (/\d[\d,.\s]*\p{Sc}\s*[-\u2212]/u.test(allBodyText)) {
      report('BIDI-02', document.body, 'Inverted negative currency sign in RTL text flow. Isolate signed values with dir="ltr".');
    }
  }

  const unitRegex = /\d[\d.,]*\s*(?:MB|GB|KB|TB|km|kg|ms)\b/;
  const unformattedCurrencyRegex = /(?<![.,\d])\d{4,}(?![.,\d])\s*₪|₪\s*(?<![.,\d])\d{4,}(?![.,\d])/;
  const rangeRegex = /(?<![.\d\u200E\u2066])\d{1,3}\s*[–—-]\s*\d{1,3}(?![.\d])/;
  const ratioRegex = /(?<![/\w.-])\d{1,4}\/\d{1,4}(?![/\w.-])/;
  const textWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let textNode;
  while ((textNode = textWalker.nextNode())) {
    const val = textNode.nodeValue || '';
    if (!val.trim()) continue;
    const parent = textNode.parentElement;
    if (!parent || parent.closest('script, style, noscript, template, svg, code, pre') || !isVisible(parent)) continue;
    const ps = getComputedStyle(parent);
    if (ps.direction === 'rtl' && unitRegex.test(val)) {
      report('BIDI-02', parent, `Unisolated measurement unit ("${val.match(unitRegex)[0]}") inside RTL text flow; wrap in <span dir="ltr" style="unicode-bidi: isolate">.`);
    }
    if (!parent.closest('input, textarea, select') && unformattedCurrencyRegex.test(val)) {
      report('BIDI-02', parent, `Unformatted 4+ digit currency amount ("${val.match(unformattedCurrencyRegex)[0]}") lacks Intl thousand separators.`);
    }
    if (ps.direction === 'rtl' && !parent.closest('[dir="ltr"], bdi, input, textarea, select, .ee-ltr-num')) {
      const strippedVal = val.replace(/\u2066[^\u2069]*\u2069/g, '');
      const rm = strippedVal.match(rangeRegex);
      if (rm && !/^\d{4}-\d{1,2}-\d{1,2}/.test(strippedVal) && !/^0\d{1,2}-\d{6,}/.test(rm[0])) {
        report('BIDI-02', parent, `Unisolated numeric range ("${rm[0]}") inside RTL text flips order; isolate with <bdi dir="ltr"> or \\u2066...\\u2069.`);
      }
      const rt = strippedVal.match(ratioRegex);
      if (rt && !/https?:\/\//.test(strippedVal)) {
        report('BIDI-02', parent, `Unisolated numeric ratio ("${rt[0]}") inside RTL text flips order; isolate with <bdi dir="ltr"> or \\u2066...\\u2069.`);
      }
    }
  }

  document.querySelectorAll('select, button, a, [role="tab"], h1, h2, h3, h4, span, p, label').forEach((el) => {
    if (!isVisible(el) || el.clientWidth <= 0) return;
    const txt = (el.textContent || '').trim();
    if (!txt || !/[\u0590-\u05FF]/.test(txt) || !/[A-Za-z]/.test(txt)) return;
    const s = getComputedStyle(el);
    const hasClipStyle = el.tagName === 'SELECT' || s.textOverflow === 'ellipsis' || s.overflowX === 'hidden' || s.overflow === 'hidden';
    if (hasClipStyle && el.scrollWidth > el.clientWidth + 4) {
      report('BIDI-02', el, `Mixed-script (Hebrew + Latin) text clipped (${el.scrollWidth}px > ${el.clientWidth}px); isolate LTR segments or allow full width.`);
    }
  });

  // 10. Spatial Canvas / Workspace Starvation (VIEW-01 — preserves intentional editorial hero imagery)
  const workspace = document.querySelector('canvas, [data-workspace], [data-canvas], [role="application"]');
  if (workspace && isVisible(workspace)) {
    const wr = workspace.getBoundingClientRect();
    const visibleH = Math.max(0, Math.min(wr.bottom, highestBottomChromeTop) - Math.max(wr.top, 0));
    if (visibleH < vh * 0.5) {
      report('VIEW-01', workspace, `Workspace starvation: only ${Math.round((visibleH / vh) * 100)}% of viewport displays active canvas.`);
    }
  }

  // 11. Stuck Loading Overlay Check (STATE-01)
  const mainRoot = document.querySelector('main, [role="main"]') || document.body;
  const nonSkeletonContent = [...mainRoot.querySelectorAll('h1, h2, table, form, img, article, .cps-grid, .ee-ed-kanban')].some(
    (node) => isVisible(node) && !node.closest('[class*="skeleton" i], [aria-busy="true"]') && node.getBoundingClientRect().height >= 40
  );
  if (nonSkeletonContent) {
    document.querySelectorAll('div, span, p, section').forEach((el) => {
      if (!isVisible(el) || el.closest('button, [role="button"], [class*="skeleton" i]')) return;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 40) return;
      if (el.parentElement && (el.parentElement.textContent || '').trim() === txt && ['fixed', 'absolute'].includes(getComputedStyle(el.parentElement).position)) return;
      if (/^(טוען(\.\.\.|…|\s|$)|loading(\.\.\.|…|\s|$)|טוען הזמנה)/i.test(txt)) {
        const es = getComputedStyle(el);
        const visibleKids = [...el.querySelectorAll('*')].filter(isVisible).length;
        if ((es.position === 'fixed' || es.position === 'absolute' || visibleKids <= 4) && el.getBoundingClientRect().height <= 260) {
          report('STATE-01', el, `Stuck loading indicator ("${txt}") visible alongside/over populated content.`);
        }
      }
    });
  }

  // 12. Touch Targets & Accessible Names on Icon Buttons (STATE-04)
  document.querySelectorAll('button, a[href], [role="button"], [role="tab"]').forEach((btn) => {
    if (!isVisible(btn)) return;
    const br = btn.getBoundingClientRect();
    const labelText = (btn.textContent || '').trim();
    const accName = labelText || btn.getAttribute('aria-label') || btn.getAttribute('aria-labelledby') || btn.getAttribute('title');
    if (!accName) {
      report('STATE-04', btn, 'Icon-only interactive control is missing aria-label.');
    }
    if (isMobile && (br.width < 32 || br.height < 32)) {
      report('STATE-04', btn, `Undersized mobile touch target (${Math.round(br.width)}x${Math.round(br.height)}px; target >= 40px).`);
    }
  });

  return { passed: issues.length === 0, viewport: `${vw}x${vh}`, dir: isRTL ? 'rtl' : 'ltr', count: issues.length, issues };
})();