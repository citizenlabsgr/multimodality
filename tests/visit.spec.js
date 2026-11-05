import { test, expect } from "@playwright/test";
import { installConsoleErrorAssertions } from "./helpers/console-errors.js";
import {
  getParkingMapCostDisplay,
  parkingSpotEveningPriceCeilingOrAbsent,
  pickEveningTierForCap,
} from "../src/shared/parking-pricing.mjs";

installConsoleErrorAssertions(test);

test.describe("Parking map (#/visit)", () => {
  async function waitForParkingData(page) {
    const dataTimeout = { timeout: 20_000 };
    await page.waitForFunction(
      () => typeof globalThis.L !== "undefined",
      dataTimeout,
    );
    await page.waitForFunction(
      () =>
        Array.isArray(window.appData?.parking?.garages) &&
        window.appData.parking.garages.length > 0,
      dataTimeout,
    );
  }

  async function waitForParkingLeafletMap(page) {
    await page.waitForFunction(
      () => typeof globalThis.__parkingMapForTest?.getZoom === "function",
      { timeout: 15000 },
    );
  }

  test("bare / redirects to #/visit and still renders DASH routes", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/#\/visit$/);
    await waitForParkingData(page);
    await expect(page.locator("#parkingAppMap")).toHaveClass(
      /leaflet-container/,
      { timeout: 15000 },
    );
    const pathCount = await page
      .locator("#parkingAppMap .leaflet-overlay-pane path")
      .count();
    expect(pathCount).toBeGreaterThan(15);
  });

  test("shows Leaflet map with DASH routes and parking spots", async ({
    page,
  }) => {
    await page.goto("/#/visit");
    await waitForParkingData(page);
    await expect(page.locator("#parkingView")).toBeVisible();
    await expect(page.locator("#appView")).toBeHidden();
    await expect(page.locator("#parkingAppMap")).toHaveClass(
      /leaflet-container/,
      {
        timeout: 15000,
      },
    );
    await expect(
      page.locator("#parkingAppMap .leaflet-overlay-pane path").first(),
    ).toBeVisible({ timeout: 5000 });
    const pathCount = await page
      .locator("#parkingAppMap .leaflet-overlay-pane path")
      .count();
    expect(pathCount).toBeGreaterThan(15);

    await expect(page.locator("#parkingMapChrome")).toBeVisible();
    await expect(page.locator("#parkingDestinationTrigger")).toBeVisible();
    await expect(
      page.locator('#parkingDestinationSelect option[value="van-andel-arena"]'),
    ).toBeAttached();

    await expect(page.locator("#parkingFilterBar button")).toHaveCount(4);
    await expect(
      page.locator('#parkingFilterBar [data-parking-category="public-garage"]'),
    ).toBeVisible();

    await page.selectOption("#parkingDestinationSelect", "van-andel-arena");
    await expect(page).toHaveURL(/#\/visit\/van-andel-arena/);
    const markerIcons = page.locator(
      "#parkingAppMap .leaflet-marker-pane .leaflet-marker-icon",
    );
    await expect(markerIcons.first()).toBeVisible({ timeout: 5000 });
    expect(await markerIcons.count()).toBeGreaterThanOrEqual(2);

    const before = await page
      .locator("#parkingAppMap .leaflet-overlay-pane path")
      .count();
    await page
      .locator('#parkingFilterBar [data-parking-category="public-garage"]')
      .click();
    await expect(page).toHaveURL(/#\/visit\/van-andel-arena\?location=/);
    await page.waitForFunction(
      (prev) =>
        document.querySelectorAll("#parkingAppMap .leaflet-overlay-pane path")
          .length < prev,
      before,
    );
  });

  test("hidden destination the-big-room: short hash links only; omitted from browse UI on #/visit", async ({
    page,
  }) => {
    await page.goto("/#/visit");
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);

    await expect(
      page.locator('#parkingDestinationSelect option[value="the-big-room"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('#parkingDestinationSelect option[value="amway-stadium"]'),
    ).toBeAttached();

    await page.locator("#parkingDestinationTrigger").click();
    await expect(page.locator("#parkingDestinationPanel")).toBeVisible();
    await expect(
      page.locator('#parkingDestinationPanel [data-dest-slug="the-big-room"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('#parkingDestinationPanel [data-dest-slug="amway-stadium"]'),
    ).toBeVisible();
    await expect(page.locator("#parkingDestMoreBtn")).toBeVisible();

    await page.locator("#parkingDestMoreBtn").click();
    await expect(page.locator("#parkingDestMoreBtn")).toHaveCount(0);
    await expect(
      page.locator('#parkingDestinationPanel [data-dest-slug="the-big-room"]'),
    ).toBeVisible();
    // Hidden venues stay below the divider, after the public list.
    const orderOk = await page.evaluate(() => {
      const panel = document.getElementById("parkingDestinationPanel");
      const section = panel?.querySelector(".parking-dest-more-section");
      if (!panel || !section) return false;
      const firstPublic = panel.querySelector(
        '[data-dest-slug="van-andel-arena"]',
      );
      const firstHidden = section.querySelector(
        '[data-dest-slug="the-big-room"]',
      );
      const amway = panel.querySelector('[data-dest-slug="amway-stadium"]');
      return !!(
        firstPublic &&
        firstHidden &&
        amway &&
        section.contains(firstHidden) &&
        !section.contains(firstPublic) &&
        !section.contains(amway) &&
        firstPublic.compareDocumentPosition(section) &
          Node.DOCUMENT_POSITION_FOLLOWING
      );
    });
    expect(orderOk).toBe(true);
    await expect(
      page.locator('#parkingDestinationSelect option[value="the-big-room"]'),
    ).toBeAttached();

    const hiddenFlagsOk = await page.evaluate(() => {
      const big = window.appData?.destinations?.find(
        (x) => x.slug === "the-big-room",
      );
      const amway = window.appData?.destinations?.find(
        (x) => x.slug === "amway-stadium",
      );
      return !!(big?.hidden === true && !amway?.hidden);
    });
    expect(hiddenFlagsOk).toBe(true);

    await page.goto("/#/the-big-room");
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);
    await expect(page).toHaveURL(/#\/visit\/the-big-room$/);
    await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
      "the-big-room",
    );

    await page.goto("/#/the-big-room?walk=5");
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);
    await expect(page).toHaveURL(/#\/visit\/the-big-room\?walk=5/);
  });

  test("parking legend help opens modal stacked above the map", async ({
    page,
  }) => {
    await page.goto("/#/visit");
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);

    await page.locator("#parkingLegendHelpBtn").click();

    const modal = page.locator("#parkingLegendModal");
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute("aria-hidden", "false");
    await expect(page.locator("#parkingLegendModalTitle")).toHaveText(
      /About Plan GR/,
    );

    const modalReceivesHitAtPanelCenter = await page.evaluate(() => {
      const panel = document.getElementById("parkingLegendModalPanel");
      if (!panel) return false;
      const r = panel.getBoundingClientRect();
      const el = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2,
      );
      return el?.closest("#parkingLegendModal") != null;
    });
    expect(modalReceivesHitAtPanelCenter).toBe(true);

    await page.locator("#parkingLegendModalClose").click();
    await expect(modal).toBeHidden();
    await expect(modal).toHaveAttribute("aria-hidden", "true");
  });

  test("loads parkingRoutePace from config.json into appData", async ({
    page,
  }) => {
    await page.goto("/#/visit");
    await waitForParkingData(page);
    const pace = await page.evaluate(() => ({
      walk: window.appData?.parkingRoutePace?.walkMinutesPerMile,
      dash: window.appData?.parkingRoutePace?.dashMilesPerHour,
      dashWait: window.appData?.parkingRoutePace?.dashBoardingWaitMinutes,
      drive: window.appData?.parkingRoutePace?.driveMilesPerHour,
    }));
    expect(pace.walk).toBe(24);
    expect(pace.dash).toBe(12);
    expect(pace.dashWait).toBe(5);
    expect(pace.drive).toBe(25);
  });

  test("route panel drive badge estimates from user location when known", async ({
    page,
  }) => {
    await page.goto(
      "/#/visit/devos-performance-hall?walk=0.4&park=public-lot:42.969938,-85.681874",
    );
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);
    const panel = page.locator("#parkingRouteInstructionsBody");
    await expect(panel).toContainText("Park at", { timeout: 15_000 });
    const driveBadge = panel.locator(".parking-route-step-badge--drive");
    await page.evaluate(() => {
      globalThis.__setParkingUserLocationForTest?.(null, null, false);
      globalThis.__syncParkingRouteInstructionsPanelForTest?.();
    });
    await expect(driveBadge).toHaveText("15+ min drive");

    await page.evaluate(() => {
      globalThis.__setParkingUserLocationForTest?.(42.95, -85.67);
      globalThis.__syncParkingRouteInstructionsPanelForTest?.();
    });

    await expect(driveBadge).not.toHaveText("15+ min drive");
    await expect(driveBadge).toHaveText(/\d+\+ min drive/);

    const floored = await page.evaluate(() => {
      const fn = globalThis.__parkingInstructionDriveEstimateMetricsForTest;
      return fn?.(42.97, -85.68, 42.9701, -85.6801) ?? "";
    });
    expect(floored).toBe("5+ min drive");
  });

  test("preserves destination and category filters in the URL across reload", async ({
    page,
  }) => {
    await page.goto("/#/visit");
    await waitForParkingData(page);

    await page.selectOption("#parkingDestinationSelect", "van-andel-arena");
    await expect(page).toHaveURL(/#\/visit\/van-andel-arena/);

    await page
      .locator('#parkingFilterBar [data-parking-category="public-garage"]')
      .click();
    await expect(page).toHaveURL(/[?&]location=/);
    await expect(page).toHaveURL(/#\/visit\/van-andel-arena/);

    await page.reload();
    await waitForParkingData(page);

    await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
      "van-andel-arena",
    );
    await expect(
      page.locator('#parkingFilterBar [data-parking-category="public-garage"]'),
    ).toHaveAttribute("aria-pressed", "false");

    await page.goto(
      "/#/visit/acrisure-amphitheater?location=private-garage,public-lot&walk=0.5",
    );
    await waitForParkingData(page);

    await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
      "acrisure-amphitheater",
    );
    await expect(
      page.locator('#parkingFilterBar [data-parking-category="public-lot"]'),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator(
        '#parkingFilterBar [data-parking-category="private-garage"]',
      ),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('#parkingFilterBar [data-parking-category="public-garage"]'),
    ).toHaveAttribute("aria-pressed", "false");
  });

  test("parses legacy category tokens (garages, osmLots) into canonical ids", async ({
    page,
  }) => {
    await page.goto("/#/visit?location=garages,osmLots");
    await waitForParkingData(page);
    await expect(
      page.locator('#parkingFilterBar [data-parking-category="public-garage"]'),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('#parkingFilterBar [data-parking-category="private-lot"]'),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('#parkingFilterBar [data-parking-category="public-lot"]'),
    ).toHaveAttribute("aria-pressed", "false");
  });

  test.describe("Destination select and inline reset", () => {
    test("destination panel stacks above Leaflet zoom controls", async ({
      page,
    }) => {
      // Narrow viewport: full-width dest dropdown overlaps map zoom (+/−).
      await page.setViewportSize({ width: 500, height: 800 });
      await page.goto("/#/visit");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      await page.locator("#parkingDestinationTrigger").click();
      const panel = page.locator("#parkingDestinationPanel");
      await expect(panel).toBeVisible();
      await expect(
        page.locator("#parkingAppMap .leaflet-control-zoom"),
      ).toBeVisible();

      const stacking = await page.evaluate(() => {
        const panelEl = document.getElementById("parkingDestinationPanel");
        const zoom = document.querySelector(
          "#parkingAppMap .leaflet-control-zoom",
        );
        if (!panelEl || !zoom) return { ok: false, reason: "missing-els" };
        const pr = panelEl.getBoundingClientRect();
        const zr = zoom.getBoundingClientRect();
        const left = Math.max(pr.left, zr.left);
        const right = Math.min(pr.right, zr.right);
        const top = Math.max(pr.top, zr.top);
        const bottom = Math.min(pr.bottom, zr.bottom);
        if (right - left < 2 || bottom - top < 2) {
          return { ok: false, reason: "no-overlap" };
        }
        const hit = document.elementFromPoint(
          (left + right) / 2,
          (top + bottom) / 2,
        );
        return {
          ok: !!(hit && panelEl.contains(hit)),
          reason: hit ? hit.id || hit.className || hit.tagName : "null",
        };
      });
      expect(stacking).toEqual(expect.objectContaining({ ok: true }));
    });

    test("shows chevron affordance when empty and hides inline reset", async ({
      page,
    }) => {
      await page.goto("/#/visit");
      await waitForParkingData(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue("");
      await expect(page.locator("#parkingDestChevron")).toBeVisible();
      await expect(page.locator("#parkingResetBtn")).toBeHidden();
    });

    test("shows inline reset and hides chevron after choosing a destination", async ({
      page,
    }) => {
      await page.goto("/#/visit");
      await waitForParkingData(page);
      await expect(page.locator("#parkingDestChevron")).toBeVisible();
      await expect(page.locator("#parkingResetBtn")).toBeHidden();

      await page.selectOption("#parkingDestinationSelect", "van-andel-arena");
      await expect(page).toHaveURL(/#\/visit\/van-andel-arena/);
      await expect(page.locator("#parkingDestChevron")).toBeHidden();
      await expect(page.locator("#parkingResetBtn")).toBeVisible();
    });

    test("shows inline reset on load when hash has destination", async ({
      page,
    }) => {
      await page.goto("/#/visit/acrisure-amphitheater?walk=0.5");
      await waitForParkingData(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
        "acrisure-amphitheater",
      );
      await expect(page.locator("#parkingDestChevron")).toBeHidden();
      await expect(page.locator("#parkingResetBtn")).toBeVisible();
    });

    test("map popup Set as destination selects finish", async ({ page }) => {
      await page.goto("/#/visit");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue("");

      const opened = await page.evaluate((slug) => {
        const map = globalThis.__parkingMapForTest;
        const L = globalThis.L;
        const dest = window.appData?.destinations?.find((d) => d.slug === slug);
        if (!map || !L || !dest) return false;
        const lat = dest.latitude ?? dest.location?.latitude;
        const lng = dest.longitude ?? dest.location?.longitude;
        let marker = null;
        function visit(layer) {
          if (marker || !layer) return;
          if (
            layer instanceof L.Marker &&
            typeof layer.getLatLng === "function"
          ) {
            const ll = layer.getLatLng();
            if (
              Math.abs(ll.lat - lat) < 1e-5 &&
              Math.abs(ll.lng - lng) < 1e-5
            ) {
              marker = layer;
              return;
            }
          }
          if (typeof layer.eachLayer === "function") {
            layer.eachLayer(visit);
          }
        }
        map.eachLayer(visit);
        if (marker && typeof marker.openPopup === "function") {
          marker.openPopup();
          return true;
        }
        return false;
      }, "van-andel-arena");

      expect(opened).toBe(true);

      const popup = page.locator(".leaflet-popup").last();
      await expect(
        popup.locator("[data-parking-destination-select-btn]"),
      ).toBeVisible();
      await popup.locator("[data-parking-destination-select-btn]").click();

      await expect(page).toHaveURL(/#\/visit\/van-andel-arena/);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
        "van-andel-arena",
      );
      await expect(page.locator("#parkingResetBtn")).toBeVisible();
    });

    test("map popup Clear selected destination removes finish", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
        "van-andel-arena",
      );

      const opened = await page.evaluate((slug) => {
        const map = globalThis.__parkingMapForTest;
        const L = globalThis.L;
        const dest = window.appData?.destinations?.find((d) => d.slug === slug);
        if (!map || !L || !dest) return false;
        const lat = dest.latitude ?? dest.location?.latitude;
        const lng = dest.longitude ?? dest.location?.longitude;
        let marker = null;
        function visit(layer) {
          if (marker || !layer) return;
          if (
            layer instanceof L.Marker &&
            typeof layer.getLatLng === "function"
          ) {
            const ll = layer.getLatLng();
            if (
              Math.abs(ll.lat - lat) < 1e-5 &&
              Math.abs(ll.lng - lng) < 1e-5
            ) {
              marker = layer;
              return;
            }
          }
          if (typeof layer.eachLayer === "function") {
            layer.eachLayer(visit);
          }
        }
        map.eachLayer(visit);
        if (marker && typeof marker.openPopup === "function") {
          marker.openPopup();
          return true;
        }
        return false;
      }, "van-andel-arena");

      expect(opened).toBe(true);

      const popup = page.locator(".leaflet-popup").last();
      await expect(
        popup.locator("[data-parking-destination-clear-btn]"),
      ).toBeVisible();
      await popup.locator("[data-parking-destination-clear-btn]").click();

      await expect(page).not.toHaveURL(/\/visit\/van-andel-arena/);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue("");
      await expect(page.locator("#parkingDestChevron")).toBeVisible();
      await expect(page.locator("#parkingResetBtn")).toBeHidden();
    });
  });

  test.describe("Selected parking spot (park query)", () => {
    /** Cherry Commerce Ramp in `data/parking/public/garages-arcgis.json` (public garage). */
    const cherrySpot = "public-garage:42.960041,-85.669489";

    async function closeParkingMapPopups(page) {
      await page.evaluate(() => {
        const map = globalThis.__parkingMapForTest;
        if (map && typeof map.closePopup === "function") map.closePopup();
      });
    }

    async function openFirstParkingCirclePopup(page) {
      await closeParkingMapPopups(page);
      await page.evaluate(() => {
        const g = globalThis.__parkingSpotsLayerForTest;
        if (!g || !g.eachLayer) throw new Error("missing parking spots layer");
        let opened = false;
        g.eachLayer((group) => {
          if (opened || !group?.eachLayer) return;
          group.eachLayer((sub) => {
            if (opened) return;
            if (
              sub.options?.parkingSpotPopupLayer &&
              typeof sub.getLatLng === "function" &&
              typeof sub.openPopup === "function"
            ) {
              sub.openPopup();
              opened = true;
            }
          });
        });
        if (!opened) throw new Error("no parking circleMarker found");
      });
    }

    /** Opens the parking circle for `spotId` (`category:lat,lng` or legacy `category~lat~lng`). */
    async function openParkingCirclePopupForSpot(page, spotId) {
      await closeParkingMapPopups(page);
      let categoryKey;
      let lat;
      let lng;
      const colon = spotId.indexOf(":");
      if (colon > 0) {
        categoryKey = spotId.slice(0, colon);
        const rest = spotId.slice(colon + 1);
        const comma = rest.indexOf(",");
        if (comma <= 0) {
          throw new Error(`invalid spotId for popup: ${spotId}`);
        }
        lat = Number(rest.slice(0, comma));
        lng = Number(rest.slice(comma + 1));
      } else {
        const parts = spotId.split("~");
        categoryKey = parts[0];
        lat = Number(parts[1]);
        lng = Number(parts[2]);
        if (parts.length !== 3) {
          throw new Error(`invalid spotId for popup: ${spotId}`);
        }
      }
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new Error(`invalid spotId for popup: ${spotId}`);
      }
      const wantLat = lat.toFixed(6);
      const wantLng = lng.toFixed(6);
      await page.evaluate(
        ({ categoryKey, wantLat, wantLng }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g || !g.eachLayer)
            throw new Error("missing parking spots layer");
          let opened = false;
          g.eachLayer((group) => {
            if (opened || !group?.eachLayer) return;
            group.eachLayer((sub) => {
              if (opened) return;
              if (
                sub.options?.parkingCategoryKey !== categoryKey ||
                !sub.options?.parkingSpotPopupLayer ||
                typeof sub.getLatLng !== "function" ||
                typeof sub.openPopup !== "function"
              ) {
                return;
              }
              const ll = sub.getLatLng();
              if (
                ll.lat.toFixed(6) === wantLat &&
                ll.lng.toFixed(6) === wantLng
              ) {
                sub.openPopup();
                opened = true;
              }
            });
          });
          if (!opened)
            throw new Error("no parking circleMarker at spot coords");
        },
        { categoryKey, wantLat, wantLng },
      );
    }

    test("park param hydrates and shows green pick marker", async ({
      page,
    }) => {
      await page.goto(`/#/visit?pay=50&park=${cherrySpot}`);
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page).toHaveURL(/[?&]park=/);
      const hasGreenPick = await page.evaluate(() => {
        const imgs = document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        );
        return [...imgs].some((img) =>
          decodeURIComponent(img.src).includes("16a34a"),
        );
      });
      expect(hasGreenPick).toBe(true);
    });

    test("reset clears park from the URL", async ({ page }) => {
      await page.goto(
        `/#/visit/van-andel-arena?pay=50&walk=0.5&park=${cherrySpot}`,
      );
      await waitForParkingData(page);
      await expect(page).toHaveURL(/[?&]park=/);
      await page.locator("#parkingResetBtn").click();
      await expect(page).toHaveURL(/#\/visit$/);
      await expect(page).not.toHaveURL(/park=/);
    });

    test("parking popup Plan to park here sets park in the URL", async ({
      page,
    }) => {
      await page.goto("/#/visit?pay=50");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await openFirstParkingCirclePopup(page);
      const popup = page.locator(".leaflet-popup").last();
      const btn = popup.locator("[data-parking-start-btn]");
      await expect(btn).toBeVisible({ timeout: 5000 });
      await expect(btn).toHaveAttribute("aria-pressed", "false");
      await expect(popup.locator("[data-parking-start-btn-label]")).toHaveText(
        "Plan to park here",
      );
      await btn.click();
      await expect(page).toHaveURL(/[?&]park=/);
      const hasGreenPick = await page.evaluate(() => {
        const imgs = document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        );
        return [...imgs].some((img) =>
          decodeURIComponent(img.src).includes("16a34a"),
        );
      });
      expect(hasGreenPick).toBe(true);

      await openFirstParkingCirclePopup(page);
      const popupAfter = page.locator(".leaflet-popup").last();
      const btnAfter = popupAfter.locator("[data-parking-start-btn]");
      await expect(btnAfter).toBeVisible({ timeout: 5000 });
      await expect(btnAfter).toHaveAttribute("aria-pressed", "true");
      await expect(
        popupAfter.locator("[data-parking-start-btn-label]"),
      ).toHaveText("Clear parking selection");
    });

    test("parking popup shows selected button when park is in the URL", async ({
      page,
    }) => {
      await page.goto(`/#/visit?pay=50&park=${cherrySpot}`);
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page).toHaveURL(/[?&]park=/);
      await page.waitForFunction(
        () => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let n = 0;
          g.eachLayer(() => {
            n += 1;
          });
          return n > 0;
        },
        { timeout: 15000 },
      );
      await openParkingCirclePopupForSpot(page, cherrySpot);
      const popup = page.locator(".leaflet-popup").last();
      const btn = popup.locator("[data-parking-start-btn]");
      await expect(btn).toBeVisible({ timeout: 10000 });
      await expect(btn).toHaveAttribute("aria-pressed", "true", {
        timeout: 10000,
      });
      await expect(popup.locator("[data-parking-start-btn-label]")).toHaveText(
        "Clear parking selection",
      );
    });

    test("legacy destination and spot params still hydrate", async ({
      page,
    }) => {
      await page.goto(`/#/visit/van-andel-arena?pay=50&spot=${cherrySpot}`);
      await waitForParkingData(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
        "van-andel-arena",
      );
      await waitForParkingLeafletMap(page);
      const hasGreenPick = await page.evaluate(() => {
        const imgs = document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        );
        return [...imgs].some((img) =>
          decodeURIComponent(img.src).includes("16a34a"),
        );
      });
      expect(hasGreenPick).toBe(true);
    });

    test("legacy venue= param still hydrates venue selector", async ({
      page,
    }) => {
      await page.goto("/#/visit?venue=van-andel-arena");
      await waitForParkingData(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
        "van-andel-arena",
      );
    });

    /** OSM private lot in `data/parking/private/lots-osm.json`. */
    const acrisurePrivateLotSpot = "private-lot:42.980445,-85.671441";

    test("setting walk slider to zero clears park and hides green pick marker", async ({
      page,
    }) => {
      await page.goto(
        `/#/visit/acrisure-amphitheater?walk=1&park=${acrisurePrivateLotSpot}`,
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      await expect(page.locator("#parkingMaxWalkSlider")).not.toHaveValue("0");

      const hadGreenBefore = await page.evaluate(() => {
        const imgs = document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        );
        return [...imgs].some((img) =>
          decodeURIComponent(img.src).includes("16a34a"),
        );
      });
      expect(hadGreenBefore).toBe(true);

      await page.locator("#parkingMaxWalkSlider").evaluate((el) => {
        el.value = "0";
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });

      await expect(page).toHaveURL(/[?&]walk=0(?:&|$)/);
      await expect(page).not.toHaveURL(/park=/);

      const hasGreenAfter = await page.evaluate(() => {
        const imgs = document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        );
        return [...imgs].some((img) =>
          decodeURIComponent(img.src).includes("16a34a"),
        );
      });
      expect(hasGreenAfter).toBe(false);
    });

    test("walk=0 in URL drops stale park on load", async ({ page }) => {
      await page.goto(
        `/#/visit/acrisure-amphitheater?walk=0&park=${acrisurePrivateLotSpot}`,
      );
      await waitForParkingData(page);
      await expect(page).not.toHaveURL(/park=/);
      await expect(page).toHaveURL(/[?&]walk=0(?:&|$)/);
    });
  });

  test.describe("Auto-recommended parking start (chooseBest)", () => {
    /**
     * Short max walk (≤ 0.5 mi) splits multimodal-DASH vs door-to-door; `chooseBest` must stay consistent
     * with the comparator sort (same contract as generous-walk test).
     */
    test("short walk cap: chooseBest matches comparator sort order", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?pay=50&walk=0.4");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const consistent = await page.evaluate(() => {
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const minSpaces =
          globalThis.__filterParkingMarkersForBestRecommendationMinSpacesForTest;
        const cmp = globalThis.__compareParkingMarkersForRecommendationForTest;
        const choose = globalThis.__chooseBestParkingStartSpotIdForTest;
        if (!markers.length || typeof cmp !== "function") return false;
        let pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        pool = typeof minSpaces === "function" ? minSpaces(pool) : pool;
        if (!pool.length) return false;
        const sorted = [...pool].sort(cmp);
        return sorted[0]?.spotId === choose();
      });

      expect(consistent).toBe(true);
    });

    test("auto pick without park= shows muted green pin (no step number)", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?pay=50&walk=0.4");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page).not.toHaveURL(/[?&]park=/);
      const glyphs = await page.evaluate(() => {
        const decodeSrc = (src) => {
          const i = src.indexOf(",");
          if (i < 0) return "";
          try {
            return decodeURIComponent(src.slice(i + 1));
          } catch {
            return "";
          }
        };
        let numberedGreen = false;
        let mutedGreen = false;
        for (const img of document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        )) {
          if (!img.src.startsWith("data:image/svg")) continue;
          const svg = decodeSrc(img.src);
          if (/fill="#16a34a">\d<\/text>/.test(svg)) numberedGreen = true;
          if (svg.includes("bbf7d0")) mutedGreen = true;
        }
        return { numberedGreen, mutedGreen };
      });
      expect(glyphs.numberedGreen).toBe(false);
      expect(glyphs.mutedGreen).toBe(true);
    });

    test("generous walk cap sorts by distance before price (comparator matches chooseBest)", async ({
      page,
    }) => {
      await page.goto("/#/visit/acrisure-amphitheater?walk=1.5&pay=50");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const consistent = await page.evaluate(() => {
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const minSpaces =
          globalThis.__filterParkingMarkersForBestRecommendationMinSpacesForTest;
        const cmp = globalThis.__compareParkingMarkersForRecommendationForTest;
        const choose = globalThis.__chooseBestParkingStartSpotIdForTest;
        if (!markers.length || typeof cmp !== "function") return false;
        let pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        pool = typeof minSpaces === "function" ? minSpaces(pool) : pool;
        if (!pool.length) return false;
        const sorted = [...pool].sort(cmp);
        return sorted[0]?.spotId === choose();
      });

      expect(consistent).toBe(true);
    });

    test("with finite pay and short max walk, chooseBest matches comparator sort order", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?pay=10&walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const filt = globalThis.__filterParkingMarkersForRecommendationForTest;
        const cmp = globalThis.__compareParkingMarkersForRecommendationForTest;
        const pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        const minSpaces =
          globalThis.__filterParkingMarkersForBestRecommendationMinSpacesForTest;
        const bestPool =
          typeof minSpaces === "function" ? minSpaces(pool) : pool;
        const hasKnownDollarPin =
          typeof filt === "function" ? filt(markers).length > 0 : false;
        if (!bestPool.length || typeof cmp !== "function") {
          return { anyPick: false, matchesSort: false };
        }
        const sorted = [...bestPool].sort(cmp);
        const id = globalThis.__chooseBestParkingStartSpotIdForTest();
        return {
          anyPick: true,
          hasKnownDollarPin,
          matchesSort: sorted[0]?.spotId === id,
        };
      });

      expect(r.anyPick).toBe(true);
      expect(r.hasKnownDollarPin).toBe(true);
      expect(r.matchesSort).toBe(true);
    });

    test("DeVos pay=45 walk=0.5 recommends a public garage before a private garage", async ({
      page,
    }) => {
      await page.goto(
        "/#/visit/devos-performance-hall?pay=45&walk=0.5&location=public-garage,private-garage",
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const id = globalThis.__chooseBestParkingStartSpotIdForTest?.();
        const markers = globalThis.__getAllParkingSpotMarkersForTest?.() || [];
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        const best = pool.find((m) => m.spotId === id);
        return {
          id,
          category: best?.categoryKey,
          poolHasPublicGarage: pool.some(
            (m) => m.categoryKey === "public-garage",
          ),
          poolHasPrivateGarage: pool.some(
            (m) => m.categoryKey === "private-garage",
          ),
        };
      });

      expect(r.poolHasPublicGarage).toBe(true);
      expect(r.poolHasPrivateGarage).toBe(true);
      expect(r.id, JSON.stringify(r)).toMatch(/^public-garage:/);
      expect(r.category).toBe("public-garage");
    });

    test("DeVos pay=45 walk=0.5 (all categories) picks city public while any public pin is eligible", async ({
      page,
    }) => {
      await page.goto("/#/visit/devos-performance-hall?pay=45&walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const id = globalThis.__chooseBestParkingStartSpotIdForTest?.();
        const markers = globalThis.__getAllParkingSpotMarkersForTest?.() || [];
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        return {
          id,
          poolHasPublic: pool.some(
            (m) =>
              m.categoryKey === "public-garage" ||
              m.categoryKey === "public-lot",
          ),
        };
      });

      expect(r.poolHasPublic).toBe(true);
      expect(r.id, JSON.stringify(r)).toMatch(/^public-/);
    });

    test("Acrisure default walk (0.8 mi) recommends farthest paid pin from venue when eligible", async ({
      page,
    }) => {
      await page.goto("/#/visit/acrisure-amphitheater?pay=50");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        function gridWalkMiles(lat1, lng1, lat2, lng2) {
          const toRad = (deg) => (deg * Math.PI) / 180;
          const midLat = (lat1 + lat2) / 2;
          const latMiPerDeg = 69.172;
          const lonMiPerDeg = latMiPerDeg * Math.cos(toRad(midLat));
          const dLatMi = Math.abs(lat2 - lat1) * latMiPerDeg;
          const dLonMi = Math.abs(lng2 - lng1) * lonMiPerDeg;
          return dLatMi + dLonMi;
        }
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const minSpaces =
          globalThis.__filterParkingMarkersForBestRecommendationMinSpacesForTest;
        const pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        const eligibleBest =
          typeof minSpaces === "function" ? minSpaces(pool) : pool;
        const dest = window.appData?.destinations?.find(
          (d) => d.slug === "acrisure-amphitheater",
        );
        const dLat = dest?.latitude ?? dest?.location?.latitude;
        const dLng = dest?.longitude ?? dest?.location?.longitude;
        if (
          !eligibleBest.length ||
          typeof globalThis.__chooseBestParkingStartSpotIdForTest !==
            "function" ||
          typeof dLat !== "number" ||
          typeof dLng !== "number"
        ) {
          return { ok: false, reason: "setup" };
        }
        const isPublicPin = (m) =>
          m.categoryKey === "public-garage" || m.categoryKey === "public-lot";
        const chosenId = globalThis.__chooseBestParkingStartSpotIdForTest();
        const chosenRow = pool.find((m) => m.spotId === chosenId);
        const bandPool =
          chosenRow != null
            ? eligibleBest.filter(
                (m) => isPublicPin(m) === isPublicPin(chosenRow),
              )
            : eligibleBest;
        let maxVenueMi = -Infinity;
        for (const m of bandPool) {
          const d = gridWalkMiles(m.lat, m.lng, dLat, dLng);
          if (Number.isFinite(d) && d > maxVenueMi) maxVenueMi = d;
        }
        const chosenVenueMi =
          chosenRow &&
          Number.isFinite(chosenRow.lat) &&
          Number.isFinite(chosenRow.lng)
            ? gridWalkMiles(chosenRow.lat, chosenRow.lng, dLat, dLng)
            : NaN;
        return {
          ok:
            Number.isFinite(chosenVenueMi) &&
            Number.isFinite(maxVenueMi) &&
            Math.abs(chosenVenueMi - maxVenueMi) <= 1e-6,
          chosenVenueMi,
          maxVenueMi,
        };
      });

      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(r.maxVenueMi).toBeGreaterThan(0);
    });

    test("Acrisure walk=1.5 without pay param recommends farthest paid pin from venue", async ({
      page,
    }) => {
      await page.goto("/#/visit/acrisure-amphitheater?walk=1.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        function gridWalkMiles(lat1, lng1, lat2, lng2) {
          const toRad = (deg) => (deg * Math.PI) / 180;
          const midLat = (lat1 + lat2) / 2;
          const latMiPerDeg = 69.172;
          const lonMiPerDeg = latMiPerDeg * Math.cos(toRad(midLat));
          const dLatMi = Math.abs(lat2 - lat1) * latMiPerDeg;
          const dLonMi = Math.abs(lng2 - lng1) * lonMiPerDeg;
          return dLatMi + dLonMi;
        }
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const minSpaces =
          globalThis.__filterParkingMarkersForBestRecommendationMinSpacesForTest;
        const pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        const eligibleBest =
          typeof minSpaces === "function" ? minSpaces(pool) : pool;
        const dest = window.appData?.destinations?.find(
          (d) => d.slug === "acrisure-amphitheater",
        );
        const dLat = dest?.latitude ?? dest?.location?.latitude;
        const dLng = dest?.longitude ?? dest?.location?.longitude;
        if (
          !eligibleBest.length ||
          typeof globalThis.__chooseBestParkingStartSpotIdForTest !==
            "function" ||
          typeof dLat !== "number" ||
          typeof dLng !== "number"
        ) {
          return {
            ok: false,
            chosenVenueMi: null,
            maxVenueMi: null,
          };
        }
        const isPublicPin = (m) =>
          m.categoryKey === "public-garage" || m.categoryKey === "public-lot";
        const chosenId = globalThis.__chooseBestParkingStartSpotIdForTest();
        const chosenRow = pool.find((m) => m.spotId === chosenId);
        const bandPool =
          chosenRow != null
            ? eligibleBest.filter(
                (m) => isPublicPin(m) === isPublicPin(chosenRow),
              )
            : eligibleBest;
        let maxVenueMi = -Infinity;
        for (const m of bandPool) {
          const d = gridWalkMiles(m.lat, m.lng, dLat, dLng);
          if (Number.isFinite(d) && d > maxVenueMi) maxVenueMi = d;
        }
        const chosenVenueMi =
          chosenRow &&
          Number.isFinite(chosenRow.lat) &&
          Number.isFinite(chosenRow.lng)
            ? gridWalkMiles(chosenRow.lat, chosenRow.lng, dLat, dLng)
            : NaN;
        return {
          ok:
            Number.isFinite(chosenVenueMi) &&
            Number.isFinite(maxVenueMi) &&
            Math.abs(chosenVenueMi - maxVenueMi) <= 1e-6,
          chosenVenueMi,
          maxVenueMi,
        };
      });

      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(r.maxVenueMi).toBeGreaterThan(0);
    });

    test("generous max walk picks farthest-from-venue paid pin among eligible (Acrisure)", async ({
      page,
    }) => {
      for (const walk of ["1", "1.5"]) {
        await page.goto(`/#/visit/acrisure-amphitheater?walk=${walk}`);
        await waitForParkingData(page);
        await waitForParkingLeafletMap(page);

        const r = await page.evaluate(() => {
          function gridWalkMiles(lat1, lng1, lat2, lng2) {
            const toRad = (deg) => (deg * Math.PI) / 180;
            const midLat = (lat1 + lat2) / 2;
            const latMiPerDeg = 69.172;
            const lonMiPerDeg = latMiPerDeg * Math.cos(toRad(midLat));
            const dLatMi = Math.abs(lat2 - lat1) * latMiPerDeg;
            const dLonMi = Math.abs(lng2 - lng1) * lonMiPerDeg;
            return dLatMi + dLonMi;
          }
          const markers = globalThis.__getAllParkingSpotMarkersForTest();
          const buildPool =
            globalThis.__buildParkingRecommendationMarkerPoolForTest;
          const minSpaces =
            globalThis.__filterParkingMarkersForBestRecommendationMinSpacesForTest;
          const pool =
            typeof buildPool === "function" ? buildPool(markers) : markers;
          const eligibleBest =
            typeof minSpaces === "function" ? minSpaces(pool) : pool;
          const dest = window.appData?.destinations?.find(
            (d) => d.slug === "acrisure-amphitheater",
          );
          const dLat = dest?.latitude ?? dest?.location?.latitude;
          const dLng = dest?.longitude ?? dest?.location?.longitude;
          if (
            !eligibleBest.length ||
            typeof globalThis.__chooseBestParkingStartSpotIdForTest !==
              "function" ||
            typeof dLat !== "number" ||
            typeof dLng !== "number"
          ) {
            return {
              ok: false,
              reason: "empty or invalid destination",
              chosenVenueMi: null,
              maxVenueMi: null,
            };
          }
          const isPublicPin = (m) =>
            m.categoryKey === "public-garage" || m.categoryKey === "public-lot";
          const chosenId = globalThis.__chooseBestParkingStartSpotIdForTest();
          const chosenRow = pool.find((m) => m.spotId === chosenId);
          const bandPool =
            chosenRow != null
              ? eligibleBest.filter(
                  (m) => isPublicPin(m) === isPublicPin(chosenRow),
                )
              : eligibleBest;
          let maxVenueMi = -Infinity;
          for (const m of bandPool) {
            const d = gridWalkMiles(m.lat, m.lng, dLat, dLng);
            if (Number.isFinite(d) && d > maxVenueMi) maxVenueMi = d;
          }
          const chosenVenueMi =
            chosenRow &&
            Number.isFinite(chosenRow.lat) &&
            Number.isFinite(chosenRow.lng)
              ? gridWalkMiles(chosenRow.lat, chosenRow.lng, dLat, dLng)
              : NaN;
          return {
            ok:
              Number.isFinite(chosenVenueMi) &&
              Number.isFinite(maxVenueMi) &&
              Math.abs(chosenVenueMi - maxVenueMi) <= 1e-6,
            chosenVenueMi,
            maxVenueMi,
          };
        });

        expect(r.ok, `walk=${walk} ${JSON.stringify(r)}`).toBe(true);
        expect(r.maxVenueMi).toBeGreaterThan(0);
      }
    });

    /**
     * 601 Ottawa Lot has only **80** spaces — below the **120** minimum for the star pick.
     * Use **`walk=1.5`** so door-to-door grid miles to GLC stay within the cap; default **0.5** mi excludes
     * this north lot while still listing closer ramps (see Acrisure **`walk=0.5`** regression test).
     */
    test("GLC Live + finite pay: no star when only eligible lots are under 120 spaces", async ({
      page,
    }) => {
      await page.goto("/#/visit/glc-live-at-20-monroe?pay=5&walk=1.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const id = await page.evaluate(() =>
        globalThis.__chooseBestParkingStartSpotIdForTest(),
      );
      expect(id).toBeUndefined();
    });

    test("best pick requires at least 120 known spaces", async ({ page }) => {
      await page.goto("/#/visit/van-andel-arena?pay=50&walk=0.4");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const id = globalThis.__chooseBestParkingStartSpotIdForTest();
        const markers = globalThis.__getAllParkingSpotMarkersForTest() || [];
        const row = markers.find((m) => m.spotId === id);
        const min =
          globalThis.__PARKING_BEST_RECOMMENDATION_MIN_SPACES_FOR_TEST ?? 120;
        return { id, totalSpaces: row?.totalSpaces, min };
      });

      expect(r.id).toBeTruthy();
      expect(r.totalSpaces).toBeGreaterThanOrEqual(r.min);
    });

    /** Government Center Ramp (910 spaces) in `data/parking/public/garages-arcgis.json`; default walk 0.8 mi, pay $40. Area 8 Lot (110 spaces) is below the star minimum. */
    test("Acrisure default walk recommends best pick among lots with at least 120 spaces", async ({
      page,
    }) => {
      await page.goto("/#/visit/acrisure-amphitheater");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const id = await page.evaluate(() =>
        globalThis.__chooseBestParkingStartSpotIdForTest(),
      );
      expect(id).toBe("public-garage:42.969055,-85.671037");
    });

    test("Acrisure private-garage and private-lot only still auto-picks", async ({
      page,
    }) => {
      await page.goto(
        "/#/visit/acrisure-amphitheater?location=private-garage,private-lot&pay=50",
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const id = globalThis.__chooseBestParkingStartSpotIdForTest();
        return {
          markerCount: markers.length,
          chosenId: id,
        };
      });

      expect(r.markerCount).toBeGreaterThan(0);
      expect(r.chosenId).toBeTruthy();
    });

    test("top suggestions: best matches chooseBest, farthest is max total walk, expensive is max known dollars", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?pay=50&walk=1.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        const candidates =
          globalThis.__chooseTopParkingStartSpotIdsForTest() || [];
        const best = globalThis.__chooseBestParkingStartSpotIdForTest();
        if (!pool.length) return { ok: false };

        const displayedDollars =
          globalThis.__parkingMarkerDisplayedPriceCeilingForTest;
        const totalWalk =
          globalThis.__parkingMarkerEstimatedTotalWalkMilesForTest;

        let maxTotalWalkMi = -Infinity;
        for (const m of pool) {
          const w = totalWalk(m);
          if (typeof w !== "number") continue;
          if (w > maxTotalWalkMi) maxTotalWalkMi = w;
        }
        let maxDisplayedDollars = -Infinity;
        for (const m of pool) {
          const c = displayedDollars(m);
          if (typeof c !== "number") continue;
          if (c > maxDisplayedDollars) maxDisplayedDollars = c;
        }

        const ids = candidates.map((c) => c.spotId);
        const roles = candidates.map((c) => c.role);
        const idRows = ids.map((id) => pool.find((m) => m.spotId === id));
        const farthestSlotWalkMi = idRows
          .filter(Boolean)
          .map((m) => totalWalk(m))
          .filter((x) => typeof x === "number")
          .reduce((acc, x) => (x > acc ? x : acc), -Infinity);
        const expensiveSlotDollars = idRows
          .filter(Boolean)
          .map((m) => displayedDollars(m))
          .filter((x) => typeof x === "number")
          .reduce((acc, x) => (x > acc ? x : acc), -Infinity);

        return {
          ok: true,
          ids,
          roles,
          best,
          uniqueIds: new Set(ids).size === ids.length,
          maxTotalWalkMi,
          farthestSlotWalkMi,
          maxDisplayedDollars,
          expensiveSlotDollars,
        };
      });

      expect(r.ok).toBe(true);
      expect(r.ids.length).toBeGreaterThan(0);
      expect(r.ids.length).toBeLessThanOrEqual(3);
      expect(r.uniqueIds).toBe(true);
      /** First entry is always the **best** pick (chooseBest), tagged with role **best**. */
      expect(r.ids[0]).toBe(r.best);
      expect(r.roles[0]).toBe("best");
      /** Roles are unique — each pin carries a single role even after dedup collapse. */
      expect(new Set(r.roles).size).toBe(r.roles.length);
      /** Some pin in the result reaches the max **total walk miles** available in the pool —
       *  walk-to-DASH-stop + walk-from-alight-to-venue for multimodal trips, otherwise the
       *  direct grid walk. The pin with the highest grid-walk-from-venue is **not** automatically
       *  the farthest anymore (e.g. a lot right on a DASH stop barely makes the user walk). */
      expect(Math.abs(r.farthestSlotWalkMi - r.maxTotalWalkMi)).toBeLessThan(
        1e-6,
      );
      /** Some pin in the result has the highest *displayed* price ceiling (popup line). */
      if (Number.isFinite(r.maxDisplayedDollars)) {
        expect(r.expensiveSlotDollars).toBe(r.maxDisplayedDollars);
      }
    });

    test("GLC Live default: $ pin matches highest displayed-popup price", async ({
      page,
    }) => {
      await page.goto("/#/visit/glc-live-at-20-monroe");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const candidates =
          globalThis.__chooseTopParkingStartSpotIdsForTest?.() || [];
        const expensive = candidates.find((c) => c.role === "expensive");
        if (!expensive) return { ok: false, reason: "no-expensive-slot" };
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        const displayedDollars =
          globalThis.__parkingMarkerDisplayedPriceCeilingForTest;
        const expensiveRow = pool.find((m) => m.spotId === expensive.spotId);
        const expensiveDollars = displayedDollars(expensiveRow);
        let maxDisplayed = -Infinity;
        for (const m of pool) {
          const c = displayedDollars(m);
          if (typeof c !== "number") continue;
          if (c > maxDisplayed) maxDisplayed = c;
        }
        return {
          ok: true,
          expensiveId: expensive.spotId,
          expensivePrice: expensiveRow?.price,
          expensiveDollars,
          maxDisplayed,
        };
      });

      expect(r.ok, JSON.stringify(r)).toBe(true);
      /** McConnell Ionia ($8-9 displayed) used to win because **`evening: "$51"`** drove the rank;
       *  now the **`$`** pin must reach the highest *displayed* dollar amount. */
      expect(r.expensiveDollars).toBe(r.maxDisplayed);
    });

    test("GLC Live default: farthest pin maximizes total foot-miles (DASH legs included)", async ({
      page,
    }) => {
      await page.goto("/#/visit/glc-live-at-20-monroe");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const candidates =
          globalThis.__chooseTopParkingStartSpotIdsForTest?.() || [];
        const markers = globalThis.__getAllParkingSpotMarkersForTest();
        const buildPool =
          globalThis.__buildParkingRecommendationMarkerPoolForTest;
        const pool =
          typeof buildPool === "function" ? buildPool(markers) : markers;
        const totalWalk =
          globalThis.__parkingMarkerEstimatedTotalWalkMilesForTest;
        const farthest = candidates.find((c) => c.role === "farthest");
        const farthestRow = pool.find((m) => m.spotId === farthest?.spotId);
        const farthestWalk = farthestRow ? totalWalk(farthestRow) : null;
        let maxPoolWalk = -Infinity;
        let maxPoolWalkId = null;
        for (const m of pool) {
          const w = totalWalk(m);
          if (typeof w !== "number") continue;
          if (w > maxPoolWalk) {
            maxPoolWalk = w;
            maxPoolWalkId = m.spotId;
          }
        }
        return {
          hasFarthest: Boolean(farthest),
          farthestSpotId: farthest?.spotId,
          farthestWalk,
          maxPoolWalk,
          maxPoolWalkId,
        };
      });

      expect(r.hasFarthest).toBe(true);
      /** Farthest pin must be the **highest total foot-miles** in the pool — this excludes
       *  pins like *Red Lion Lot* (high grid-walk but tiny total walk because both endpoints
       *  sit on DASH stops) and instead surfaces pins that actually require the user to walk
       *  the most, e.g. *McConnell Ionia Lot* for GLC Live by default. */
      expect(r.farthestSpotId).toBe(r.maxPoolWalkId);
      expect(Math.abs(r.farthestWalk - r.maxPoolWalk)).toBeLessThan(1e-6);
    });

    test("muted-green pins use star/walk/dollar glyphs matching their roles", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?pay=50&walk=1.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page).not.toHaveURL(/[?&]park=/);

      const r = await page.evaluate(() => {
        const decodeSrc = (src) => {
          const i = src.indexOf(",");
          if (i < 0) return "";
          try {
            return decodeURIComponent(src.slice(i + 1));
          } catch {
            return "";
          }
        };
        let mutedGreenCount = 0;
        const glyphsSeen = [];
        let saturatedNumberedGreen = false;
        for (const img of document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        )) {
          if (!img.src.startsWith("data:image/svg")) continue;
          const svg = decodeSrc(img.src);
          if (svg.includes("bbf7d0")) {
            mutedGreenCount += 1;
            const m = svg.match(/data-parking-pick-glyph="(best|walk|dollar)"/);
            if (m) glyphsSeen.push(m[1]);
          }
          if (/fill="#16a34a">\d<\/text>/.test(svg))
            saturatedNumberedGreen = true;
        }
        const candidates =
          globalThis.__chooseTopParkingStartSpotIdsForTest?.() || [];
        const expectedRoles = candidates.map((c) => c.role);
        return {
          mutedGreenCount,
          glyphsSeen,
          saturatedNumberedGreen,
          expectedRoles,
        };
      });
      expect(r.saturatedNumberedGreen).toBe(false);
      expect(r.mutedGreenCount).toBeGreaterThanOrEqual(1);
      expect(r.mutedGreenCount).toBeLessThanOrEqual(3);
      expect(r.mutedGreenCount).toBe(r.expectedRoles.length);
      /** Map each role tag to the glyph the SVG should carry. */
      const roleToGlyph = (role) =>
        role === "best" ? "best" : role === "farthest" ? "walk" : "dollar";
      expect(r.glyphsSeen.sort()).toEqual(
        r.expectedRoles.map(roleToGlyph).sort(),
      );
    });

    test("committing park= collapses suggestions to the single committed pin", async ({
      page,
    }) => {
      await page.goto(
        "/#/visit/acrisure-amphitheater?walk=0.5&park=private-lot:42.972319,-85.682491",
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const decodeSrc = (src) => {
          const i = src.indexOf(",");
          if (i < 0) return "";
          try {
            return decodeURIComponent(src.slice(i + 1));
          } catch {
            return "";
          }
        };
        let mutedGreenCount = 0;
        let saturatedGreenCount = 0;
        for (const img of document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        )) {
          if (!img.src.startsWith("data:image/svg")) continue;
          const svg = decodeSrc(img.src);
          if (svg.includes("bbf7d0")) mutedGreenCount += 1;
          if (
            svg.includes('fill="#16a34a"') &&
            svg.includes('stroke="#ffffff"')
          )
            saturatedGreenCount += 1;
        }
        return { mutedGreenCount, saturatedGreenCount };
      });
      expect(r.mutedGreenCount).toBe(0);
      expect(r.saturatedGreenCount).toBe(1);
    });
  });

  test.describe("Evening price cap (pay)", () => {
    /** Cherry Commerce Ramp — events $12–15, evening $51 in `data/parking/public/garages-arcgis.json`. */
    const cherryCoords = "public-garage:42.960041,-85.669489";
    const cherryPricing = {
      daily: 24,
      evening: 51,
      events: [12, 15],
      hourly: 4,
    };

    async function parkingSpotOnMap(page, spotCoords) {
      return page.evaluate(
        ({ spotCoords }) => {
          const colon = spotCoords.indexOf(":");
          const categoryKey = spotCoords.slice(0, colon);
          const rest = spotCoords.slice(colon + 1);
          const comma = rest.indexOf(",");
          const lat = Number(rest.slice(0, comma));
          const lng = Number(rest.slice(comma + 1));
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === categoryKey &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === lat.toFixed(6) &&
                  ll.lng.toFixed(6) === lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { spotCoords },
      );
    }

    test("pay cap tier order prefers events over evening for public garages", () => {
      expect(pickEveningTierForCap(cherryPricing, "public-garage")).toEqual({
        key: "events",
        value: [12, 15],
      });
      expect(
        parkingSpotEveningPriceCeilingOrAbsent(cherryPricing, "public-garage"),
      ).toBe(15);
    });

    test("visit card prefers evening over daily when both are set (no events)", () => {
      const ellisLike = { hourly: 4, evening: 6, daily: 12 };
      expect(getParkingMapCostDisplay(ellisLike, "ellis-lot").text).toBe(
        "$6 evening ($4 hourly)",
      );
      expect(getParkingMapCostDisplay(ellisLike, "private-lot").text).toBe(
        "$6 evening ($4 hourly)",
      );
      expect(
        getParkingMapCostDisplay(
          { events: [8, 9], evening: 51, daily: 10, hourly: 1 },
          "public-lot",
        ).text,
      ).toBe("$8–$9 events ($1 hourly)");
      expect(
        getParkingMapCostDisplay({ daily: 12, hourly: 4 }, "ellis-lot").text,
      ).toBe("$12 daily ($4 hourly)");
    });

    test("hydrates slider and label from pay in the URL", async ({ page }) => {
      await page.goto("/#/visit?pay=25");
      await waitForParkingData(page);
      await expect(page.locator("#parkingMaxEveningSlider")).toHaveValue("25");
      await expect(page.locator("#parkingMaxEveningBudgetOut")).toHaveText(
        "$25",
      );
    });

    test("Cherry Commerce Ramp stays on map when events tier is within pay cap", async ({
      page,
    }) => {
      await page.goto(
        "/#/visit/acrisure-amphitheater?pay=45&park=private-lot:42.970247,-85.679696",
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      expect(await parkingSpotOnMap(page, cherryCoords)).toBe(true);
    });

    test("Cherry Commerce Ramp is hidden when events tier exceeds pay cap", async ({
      page,
    }) => {
      await page.goto("/#/visit/acrisure-amphitheater?pay=10");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      expect(await parkingSpotOnMap(page, cherryCoords)).toBe(false);
    });

    test("Red Lion Lot uses daily rate for pay cap when hourly+daily set", async ({
      page,
    }) => {
      await page.goto("/#/visit?pay=15");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const found = await page.evaluate(() => {
        const p = window.appData?.parking;
        const lots = [
          ...(Array.isArray(p?.osmLots) ? p.osmLots : []),
          ...(Array.isArray(p?.airGarageLots) ? p.airGarageLots : []),
        ];
        const item = lots.find(
          (x) => typeof x?.name === "string" && x.name.includes("Red Lion Lot"),
        );
        if (!item?.location) return false;
        const lat = item.location.latitude;
        const lng = item.location.longitude;
        if (typeof lat !== "number" || typeof lng !== "number") return false;
        const g = globalThis.__parkingSpotsLayerForTest;
        if (!g?.eachLayer) return false;
        let hit = false;
        g.eachLayer((group) => {
          if (!group?.eachLayer) return;
          group.eachLayer((m) => {
            if (
              m.options?.parkingCategoryKey === "private-lot" &&
              m.options?.parkingSpotPopupLayer &&
              typeof m.getLatLng === "function"
            ) {
              const ll = m.getLatLng();
              if (
                Math.abs(ll.lat - lat) < 1e-4 &&
                Math.abs(ll.lng - lng) < 1e-4
              ) {
                hit = true;
              }
            }
          });
        });
        return hit;
      });
      expect(found).toBe(true);
    });

    test("shows Free only label when pay is 0", async ({ page }) => {
      await page.goto("/#/visit?pay=0");
      await waitForParkingData(page);
      await expect(page.locator("#parkingMaxEveningSlider")).toHaveValue("0");
      await expect(page.locator("#parkingMaxEveningBudgetOut")).toHaveText(
        "Free only",
      );
    });

    test("unknown-price private spots are hidden while pay is capped and shown at any price", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?pay=0&walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const unknownCoords = { lat: 42.960141, lng: -85.669389 };
      await page.evaluate(
        ({ unknownCoords }) => {
          const lots = window.appData?.parking?.osmLots;
          if (!Array.isArray(lots)) return;
          const exists = lots.some((x) => {
            const lat = x?.location?.latitude;
            const lng = x?.location?.longitude;
            return (
              typeof lat === "number" &&
              typeof lng === "number" &&
              lat.toFixed(6) === unknownCoords.lat.toFixed(6) &&
              lng.toFixed(6) === unknownCoords.lng.toFixed(6)
            );
          });
          if (exists) return;
          lots.push({
            name: "Unknown Price Test Lot",
            location: {
              latitude: unknownCoords.lat,
              longitude: unknownCoords.lng,
            },
            pricing: {},
          });
        },
        { unknownCoords },
      );
      await page.evaluate(() => {
        document
          .getElementById("parkingMaxEveningSlider")
          ?.dispatchEvent(new Event("change", { bubbles: true }));
      });
      const hiddenAtFreeOnly = await page.evaluate(
        ({ unknownCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "private-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === unknownCoords.lat.toFixed(6) &&
                  ll.lng.toFixed(6) === unknownCoords.lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { unknownCoords },
      );
      expect(hiddenAtFreeOnly).toBe(false);

      await page.evaluate(() => {
        window.location.hash = "#/visit/van-andel-arena?pay=5&walk=0.5";
      });
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      const hiddenAtLowCap = await page.evaluate(
        ({ unknownCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "private-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === unknownCoords.lat.toFixed(6) &&
                  ll.lng.toFixed(6) === unknownCoords.lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { unknownCoords },
      );
      expect(hiddenAtLowCap).toBe(false);

      await page.evaluate(() => {
        window.location.hash = "#/visit/van-andel-arena?pay=50&walk=0.5";
      });
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await page.waitForFunction(
        ({ unknownCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "private-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === unknownCoords.lat.toFixed(6) &&
                  ll.lng.toFixed(6) === unknownCoords.lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { unknownCoords },
        { timeout: 15000 },
      );
    });

    test("public lots with no pricing (shown as Free) pass any pay cap including free-only", async ({
      page,
    }) => {
      expect(
        parkingSpotEveningPriceCeilingOrAbsent(undefined, "public-lot"),
      ).toBe(0);
      expect(parkingSpotEveningPriceCeilingOrAbsent({}, "public-lot")).toBe(0);
      expect(
        parkingSpotEveningPriceCeilingOrAbsent(undefined, "private-lot"),
      ).toBe(null);

      await page.goto("/#/visit/van-andel-arena?pay=0&walk=2");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const westFultonCoords = { lat: 42.963694, lng: -85.687092 };
      await page.waitForFunction(
        ({ westFultonCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "public-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  Math.abs(ll.lat - westFultonCoords.lat) < 1e-4 &&
                  Math.abs(ll.lng - westFultonCoords.lng) < 1e-4
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { westFultonCoords },
        { timeout: 15000 },
      );
    });

    test("ArcGIS hourly with weekends/weekday-evening prose counts as free under pay cap", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?pay=15&walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const freeTierCoords = { lat: 42.960241, lng: -85.669289 };
      await page.evaluate(
        ({ freeTierCoords }) => {
          const lots = window.appData?.parking?.lots;
          if (!Array.isArray(lots)) return;
          const exists = lots.some((x) => {
            const lat = x?.location?.latitude;
            const lng = x?.location?.longitude;
            return (
              typeof lat === "number" &&
              typeof lng === "number" &&
              lat.toFixed(6) === freeTierCoords.lat.toFixed(6) &&
              lng.toFixed(6) === freeTierCoords.lng.toFixed(6)
            );
          });
          if (exists) return;
          lots.push({
            name: "Evening free tier test lot",
            location: {
              latitude: freeTierCoords.lat,
              longitude: freeTierCoords.lng,
            },
            pricing: {
              hourlyFreeWhen: "Weekends and Weekdays after 7pm",
            },
          });
        },
        { freeTierCoords },
      );
      await page.evaluate(() => {
        document
          .getElementById("parkingMaxEveningSlider")
          ?.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.waitForFunction(
        ({ freeTierCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "public-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === freeTierCoords.lat.toFixed(6) &&
                  ll.lng.toFixed(6) === freeTierCoords.lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { freeTierCoords },
        { timeout: 15000 },
      );
    });

    test("hourly-only pricing assumes six hours for max-evening pay cap", async ({
      page,
    }) => {
      const hourlyOnlyCoords = { lat: 42.960151, lng: -85.669399 };
      await page.goto(
        "/#/visit/van-andel-arena?pay=25&location=private-lot&walk=0.5",
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      await page.evaluate(
        ({ hourlyOnlyCoords }) => {
          const p = window.appData?.parking;
          const osm = p?.osmLots;
          const air = p?.airGarageLots;
          const scan = [
            ...(Array.isArray(osm) ? osm : []),
            ...(Array.isArray(air) ? air : []),
          ];
          const exists = scan.some((x) => {
            const lat = x?.location?.latitude;
            const lng = x?.location?.longitude;
            return (
              typeof lat === "number" &&
              typeof lng === "number" &&
              lat.toFixed(6) === hourlyOnlyCoords.lat.toFixed(6) &&
              lng.toFixed(6) === hourlyOnlyCoords.lng.toFixed(6)
            );
          });
          if (exists) return;
          if (Array.isArray(osm)) {
            osm.push({
              name: "Six-hour hourly cap test lot",
              location: {
                latitude: hourlyOnlyCoords.lat,
                longitude: hourlyOnlyCoords.lng,
              },
              pricing: { hourly: 4.99 },
            });
          }
        },
        { hourlyOnlyCoords },
      );
      await page.evaluate(() => {
        document
          .getElementById("parkingMaxEveningSlider")
          ?.dispatchEvent(new Event("change", { bubbles: true }));
      });

      const markerPresentAt25 = await page.evaluate(
        ({ hourlyOnlyCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "private-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === hourlyOnlyCoords.lat.toFixed(6) &&
                  ll.lng.toFixed(6) === hourlyOnlyCoords.lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { hourlyOnlyCoords },
      );
      expect(markerPresentAt25).toBe(false);

      await page.evaluate(() => {
        window.location.hash =
          "#/visit/van-andel-arena?pay=35&location=private-lot&walk=0.5";
      });
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await page.waitForFunction(
        ({ hourlyOnlyCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "private-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === hourlyOnlyCoords.lat.toFixed(6) &&
                  ll.lng.toFixed(6) === hourlyOnlyCoords.lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { hourlyOnlyCoords },
        { timeout: 15000 },
      );
    });

    test("unknown-price private OSM lots are hidden while pay is capped", async ({
      page,
    }) => {
      await page.goto(
        "/#/visit/van-andel-arena?pay=10&location=private-lot&walk=0.5",
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const unknownCoords = { lat: 42.960141, lng: -85.669389 };
      await page.evaluate(
        ({ unknownCoords }) => {
          const p = window.appData?.parking;
          const osm = p?.osmLots;
          const air = p?.airGarageLots;
          const scan = [
            ...(Array.isArray(osm) ? osm : []),
            ...(Array.isArray(air) ? air : []),
          ];
          const exists = scan.some((x) => {
            const lat = x?.location?.latitude;
            const lng = x?.location?.longitude;
            return (
              typeof lat === "number" &&
              typeof lng === "number" &&
              lat.toFixed(6) === unknownCoords.lat.toFixed(6) &&
              lng.toFixed(6) === unknownCoords.lng.toFixed(6)
            );
          });
          if (exists) return;
          if (Array.isArray(osm)) {
            osm.push({
              name: "Unknown Private Lot Test",
              location: {
                latitude: unknownCoords.lat,
                longitude: unknownCoords.lng,
              },
              pricing: {},
            });
          }
        },
        { unknownCoords },
      );
      await page.evaluate(() => {
        document
          .getElementById("parkingMaxEveningSlider")
          ?.dispatchEvent(new Event("change", { bubbles: true }));
      });
      const hiddenWhileCapped = await page.evaluate(
        ({ unknownCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "private-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === unknownCoords.lat.toFixed(6) &&
                  ll.lng.toFixed(6) === unknownCoords.lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { unknownCoords },
      );
      expect(hiddenWhileCapped).toBe(false);

      await page.evaluate(() => {
        window.location.hash =
          "#/visit/van-andel-arena?pay=50&location=private-lot&walk=0.5";
      });
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await page.waitForFunction(
        ({ unknownCoords }) => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return false;
          let found = false;
          g.eachLayer((group) => {
            if (!group?.eachLayer) return;
            group.eachLayer((m) => {
              if (
                m.options?.parkingCategoryKey === "private-lot" &&
                m.options?.parkingSpotPopupLayer &&
                typeof m.getLatLng === "function"
              ) {
                const ll = m.getLatLng();
                if (
                  ll.lat.toFixed(6) === unknownCoords.lat.toFixed(6) &&
                  ll.lng.toFixed(6) === unknownCoords.lng.toFixed(6)
                ) {
                  found = true;
                }
              }
            });
          });
          return found;
        },
        { unknownCoords },
        { timeout: 15000 },
      );
    });

    test("after pay is in the URL, sliding to default $40 keeps pay=40", async ({
      page,
    }) => {
      await page.goto("/#/visit?pay=25");
      await waitForParkingData(page);
      await page.evaluate(() => {
        const el = document.getElementById("parkingMaxEveningSlider");
        el.value = "40";
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await expect(page).toHaveURL(/[?&]pay=40(?:&|$)/);
    });
  });

  test.describe("Walk distance (walk)", () => {
    test("hydrates walk and shows mi + minute hint", async ({ page }) => {
      await page.goto("/#/visit");
      await waitForParkingData(page);
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("8");
      await expect(page.locator("#parkingMaxWalkBudgetOut")).toHaveText(
        "0.8 mi (~19 min)",
      );
    });

    test("after walk is in the URL, sliding to default 0.8 mi keeps walk=0.8", async ({
      page,
    }) => {
      await page.goto("/#/visit?walk=0.4");
      await waitForParkingData(page);
      await page.evaluate(() => {
        const el = document.getElementById("parkingMaxWalkSlider");
        el.value = "8";
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await expect(page).toHaveURL(/[?&]walk=0\.8(?:&|$)/);
    });

    test("hydrates maximum walk distance 1.5 mi", async ({ page }) => {
      await page.goto("/#/visit?walk=1.5");
      await waitForParkingData(page);
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("15");
      await expect(page.locator("#parkingMaxWalkBudgetOut")).toHaveText(
        "1.5 mi (~36 min)",
      );
    });

    test("walk=0.1 shows feet and minute hint", async ({ page }) => {
      await page.goto("/#/visit?walk=0.1");
      await waitForParkingData(page);
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("1");
      await expect(page.locator("#parkingMaxWalkBudgetOut")).toHaveText(
        "500 ft (~2 min)",
      );
    });

    test("walk=0.3 shows feet and minute hint", async ({ page }) => {
      await page.goto("/#/visit?walk=0.3");
      await waitForParkingData(page);
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("3");
      await expect(page.locator("#parkingMaxWalkBudgetOut")).toHaveText(
        "2,000 ft (~7 min)",
      );
    });

    test("walk=0.4 shows feet and minute hint", async ({ page }) => {
      await page.goto("/#/visit?walk=0.4");
      await waitForParkingData(page);
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("4");
      await expect(page.locator("#parkingMaxWalkBudgetOut")).toHaveText(
        "2,000 ft (~10 min)",
      );
    });

    test("walk=0 hydrates slider minimum — no distance", async ({ page }) => {
      await page.goto("/#/visit?walk=0");
      await waitForParkingData(page);
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("0");
      await expect(page.locator("#parkingMaxWalkBudgetOut")).toHaveText(
        "No distance",
      );
    });

    test("walk=0 with finish applies strict walk-to-DASH filter (not unlimited pins)", async ({
      page,
    }) => {
      async function countParkingCircles() {
        return page.evaluate(() => {
          const g = globalThis.__parkingSpotsLayerForTest;
          if (!g?.eachLayer) return 0;
          let n = 0;
          g.eachLayer(() => {
            n += 1;
          });
          return n;
        });
      }

      await page.goto("/#/visit/acrisure-amphitheater?walk=1.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("15");
      const generousWalkCount = await countParkingCircles();

      await page.locator("#parkingMaxWalkSlider").evaluate((el) => {
        el.value = "0";
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });

      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("0");
      await expect(page).toHaveURL(/[?&]walk=0(?:&|$)/);
      const walkZeroCount = await countParkingCircles();

      expect(generousWalkCount).toBeGreaterThan(0);
      expect(walkZeroCount).toBeLessThan(generousWalkCount);
    });

    /** Winning trip (DASH or door-only): every walk segment must fit **`walk`** (regression: `#/visit/acrisure-amphitheater?walk=0.5`). */
    test("Acrisure walk=0.5: every listed pin fits displayed walks within cap", async ({
      page,
    }) => {
      await page.goto("/#/visit/acrisure-amphitheater?walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const r = await page.evaluate(() => {
        const fn = globalThis.__parkingSpotWalkLegsWithinCapForTest;
        const markers = globalThis.__getAllParkingSpotMarkersForTest?.();
        const dest = window.appData?.destinations?.find(
          (d) => d.slug === "acrisure-amphitheater",
        );
        const dLat = dest?.latitude ?? dest?.location?.latitude;
        const dLng = dest?.longitude ?? dest?.location?.longitude;
        if (
          typeof fn !== "function" ||
          !Array.isArray(markers) ||
          typeof dLat !== "number" ||
          typeof dLng !== "number"
        ) {
          return { ok: false, reason: "setup", n: 0, bad: 0 };
        }
        const cap = 0.5;
        let bad = 0;
        for (const m of markers) {
          if (!fn(m.lat, m.lng, dLat, dLng, cap)) bad += 1;
        }
        return { ok: bad === 0, bad, n: markers.length };
      });

      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(r.n, JSON.stringify(r)).toBeGreaterThan(0);
    });
  });

  test.describe("Walk overlay vs DASH", () => {
    test("straight parking→venue walk fits max walk → direct overlay only", async ({
      page,
    }) => {
      await page.goto(
        "/#/visit/acrisure-amphitheater?park=public-lot:42.961773,-85.670616&walk=1",
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
        "acrisure-amphitheater",
      );
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("10");
      await page.waitForFunction(
        () =>
          typeof globalThis.__parkingWalkUsesDashOverlay === "boolean" &&
          globalThis.__parkingWalkUsesDashOverlay === false,
        { timeout: 15000 },
      );
      const pinGlyphs = await page.evaluate(() => {
        const decodeSrc = (src) => {
          const i = src.indexOf(",");
          if (i < 0) return "";
          try {
            return decodeURIComponent(src.slice(i + 1));
          } catch {
            return "";
          }
        };
        let greenGlyph = null;
        let redGlyph = null;
        for (const img of document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        )) {
          if (!img.src.startsWith("data:image/svg")) continue;
          const svg = decodeSrc(img.src);
          const g = svg.match(/fill="#16a34a">(\d)<\/text>/);
          if (g) greenGlyph = g[1];
          const r = svg.match(/fill="#dc2626">(\d)<\/text>/);
          if (r) redGlyph = r[1];
        }
        return { greenGlyph, redGlyph };
      });
      expect(pinGlyphs.greenGlyph).toBe("1");
      expect(pinGlyphs.redGlyph).toBe("2");
    });

    test("trip step digits on pins only when finish and start are both in the URL", async ({
      page,
    }) => {
      /** Same lot as “straight parking→venue walk” — stays eligible under default filters. */
      const acrisureLot = "public-lot:42.961773,-85.670616";
      await page.goto("/#/visit/acrisure-amphitheater?walk=1");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      const noDigitTextInPins = await page.evaluate(() => {
        const decodeSrc = (src) => {
          const i = src.indexOf(",");
          if (i < 0) return "";
          try {
            return decodeURIComponent(src.slice(i + 1));
          } catch {
            return "";
          }
        };
        for (const img of document.querySelectorAll(
          "#parkingAppMap .leaflet-marker-pane img",
        )) {
          if (!img.src.startsWith("data:image/svg")) continue;
          const svg = decodeSrc(img.src);
          if (/fill="#(?:16a34a|dc2626|933145)">\d<\/text>/.test(svg)) {
            return false;
          }
        }
        return true;
      });
      expect(noDigitTextInPins).toBe(true);

      await page.goto(
        `/#/visit/acrisure-amphitheater?walk=1&park=${acrisureLot}`,
      );
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);

      await page.waitForFunction(
        () => {
          const decodeSrc = (src) => {
            const i = src.indexOf(",");
            if (i < 0) return "";
            try {
              return decodeURIComponent(src.slice(i + 1));
            } catch {
              return "";
            }
          };
          if (
            typeof globalThis.__parkingTripStepNumbersHashReadyForTest !==
              "function" ||
            !globalThis.__parkingTripStepNumbersHashReadyForTest()
          ) {
            return false;
          }
          let greenNum = false;
          let finishNum = false;
          for (const img of document.querySelectorAll("#parkingAppMap img")) {
            if (!img.src?.startsWith("data:image/svg")) continue;
            const svg = decodeSrc(img.src);
            if (/fill="#16a34a">\d<\/text>/.test(svg)) greenNum = true;
            if (/fill="#dc2626">\d<\/text>/.test(svg)) finishNum = true;
          }
          return greenNum && finishNum;
        },
        { timeout: 20000 },
      );
    });

    test("walk=0 omits walk and DASH trip overlays (free-only lot + finish)", async ({
      page,
    }) => {
      await page.goto("/#/visit/acrisure-amphitheater?pay=0&walk=0");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
        "acrisure-amphitheater",
      );
      await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("0");
      await page.waitForFunction(
        () =>
          typeof globalThis.__parkingWalkUsesDashOverlay === "boolean" &&
          globalThis.__parkingWalkUsesDashOverlay === false,
        { timeout: 15000 },
      );
      await expect(
        page.locator(
          "#parkingAppMap .leaflet-overlay-pane path.parking-estimated-walk-line-path",
        ),
      ).toHaveCount(0);
      await expect(
        page.locator(
          "#parkingAppMap .leaflet-overlay-pane path.parking-dash-trip-segment-path",
        ),
      ).toHaveCount(0);
    });
  });

  test("fits map bounds to start and finish when both are set", async ({
    page,
  }) => {
    const cherrySpot = "public-garage:42.960041,-85.669489";
    await page.goto(
      `/#/visit/van-andel-arena?pay=50&walk=0.5&park=${cherrySpot}`,
    );
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);
    await page.waitForFunction(
      () => typeof globalThis.__parkingMapForTest?.getBounds === "function",
      { timeout: 15000 },
    );

    const bothInside = await page.evaluate(() => {
      const map = globalThis.__parkingMapForTest;
      const L = globalThis.L;
      const dest = window.appData?.destinations?.find(
        (d) => d.slug === "van-andel-arena",
      );
      if (!map?.getBounds || !L || !dest) return false;
      const lat = dest.latitude ?? dest.location?.latitude;
      const lng = dest.longitude ?? dest.location?.longitude;
      if (typeof lat !== "number" || typeof lng !== "number") return false;
      const b = map.getBounds();
      const startLat = 42.960041;
      const startLng = -85.669489;
      return (
        b.contains(L.latLng(lat, lng)) &&
        b.contains(L.latLng(startLat, startLng))
      );
    });

    expect(bothInside).toBe(true);
  });

  test("reset clears URL and destination", async ({ page }) => {
    await page.goto("/#/visit/van-andel-arena?location=public-garage&walk=0.5");
    await waitForParkingData(page);

    await expect(page.locator("#parkingDestinationSelect")).toHaveValue(
      "van-andel-arena",
    );
    await expect(page.locator("#parkingDestChevron")).toBeHidden();
    await expect(page.locator("#parkingResetBtn")).toBeVisible();

    await page.locator("#parkingResetBtn").click();
    await expect(page).toHaveURL(/#\/visit$/, { timeout: 15_000 });
    await expect(page.locator("#parkingMaxEveningSlider")).toHaveValue("40");
    await expect(page.locator("#parkingMaxEveningBudgetOut")).toHaveText("$40");
    await expect(page.locator("#parkingMaxWalkSlider")).toHaveValue("8");
    await expect(page.locator("#parkingMaxWalkBudgetOut")).toHaveText(
      "0.8 mi (~19 min)",
    );
    await expect(page.locator("#parkingDestinationSelect")).toHaveValue("");
    await expect(page.locator("#parkingDestChevron")).toBeVisible();
    await expect(page.locator("#parkingResetBtn")).toBeHidden();
    await expect(
      page.locator('#parkingFilterBar [data-parking-category="public-garage"]'),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("route panel walk badges never show 0 mi (short legs use feet or time only)", async ({
    page,
  }) => {
    await page.goto(
      "/#/visit/devos-performance-hall?walk=0.4&park=public-lot:42.969938,-85.681874",
    );
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);
    const panel = page.locator("#parkingRouteInstructionsBody");
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel).not.toContainText("0 mi");
    const walkBadges = panel.locator(".parking-route-step-badge--walk");
    const n = await walkBadges.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      await expect(walkBadges.nth(i)).not.toContainText("0 mi");
    }
  });

  test("refits map view when a category filter changes", async ({ page }) => {
    /**
     * Explicit subset so enabling another category adds pins. Use **public-lot** (city lots),
     * not private-lot: at tight walk caps OSM private lots can still be empty for this venue while
     * the hash updates — then marker count and fitBounds never move and the poll times out.
     */
    await page.goto("/#/visit/van-andel-arena?walk=1.5&location=public-garage");
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);

    const before = await page.evaluate(() => {
      const m = globalThis.__parkingMapForTest;
      const c = m.getCenter();
      return {
        z: m.getZoom(),
        lat: c.lat,
        lng: c.lng,
        n: globalThis.__getAllParkingSpotMarkersForTest?.()?.length ?? 0,
      };
    });
    expect(before.n).toBeGreaterThan(0);

    await page
      .locator('#parkingFilterBar [data-parking-category="public-lot"]')
      .click();
    await expect(page).toHaveURL(/[?&]location=/);
    await expect(page).toHaveURL(/public-lot/);

    await expect
      .poll(
        async () => {
          return page.evaluate((prev) => {
            const m = globalThis.__parkingMapForTest;
            if (!m || !prev) return false;
            const markers =
              globalThis.__getAllParkingSpotMarkersForTest?.()?.length ?? 0;
            const z = m.getZoom();
            const c = m.getCenter();
            const mapChanged =
              z !== prev.z ||
              Math.abs(c.lat - prev.lat) > 1e-5 ||
              Math.abs(c.lng - prev.lng) > 1e-5;
            return mapChanged || markers !== prev.n;
          }, before);
        },
        { timeout: 15_000 },
      )
      .toBe(true);
  });

  test("refits when private-lot filter is turned off (tighter bbox can zoom in)", async ({
    page,
  }) => {
    await page.goto(
      "/#/visit/van-andel-arena?walk=1.5&location=public-garage,public-lot,private-garage,private-lot",
    );
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);

    const before = await page.evaluate(() => {
      const m = globalThis.__parkingMapForTest;
      const c = m.getCenter();
      return {
        z: m.getZoom(),
        lat: c.lat,
        lng: c.lng,
        n: globalThis.__getAllParkingSpotMarkersForTest?.()?.length ?? 0,
      };
    });
    expect(before.n).toBeGreaterThan(0);

    await page
      .locator('#parkingFilterBar [data-parking-category="private-lot"]')
      .click();
    await expect(page).toHaveURL(/[?&]location=/);

    await expect
      .poll(
        async () => {
          return page.evaluate((prev) => {
            const m = globalThis.__parkingMapForTest;
            if (!m || !prev) return false;
            const markers =
              globalThis.__getAllParkingSpotMarkersForTest?.()?.length ?? 0;
            const z = m.getZoom();
            const c = m.getCenter();
            const mapChanged =
              z !== prev.z ||
              Math.abs(c.lat - prev.lat) > 1e-5 ||
              Math.abs(c.lng - prev.lng) > 1e-5;
            return mapChanged || markers !== prev.n;
          }, before);
        },
        { timeout: 15_000 },
      )
      .toBe(true);
  });

  test.describe("Auto recommendation without park= in URL", () => {
    test("evening slider does not add park when destination is selected", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page).not.toHaveURL(/[?&]park=/);
      await page.evaluate(() => {
        const el = document.getElementById("parkingMaxEveningSlider");
        el.value = "35";
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await expect(page).not.toHaveURL(/[?&]park=/);
    });

    test("walk slider does not add park when destination is selected", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page).not.toHaveURL(/[?&]park=/);
      await page.evaluate(() => {
        const el = document.getElementById("parkingMaxWalkSlider");
        el.value = "9";
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await expect(page).not.toHaveURL(/[?&]park=/);
    });

    test("destination select does not add park when choosing destination", async ({
      page,
    }) => {
      await page.goto("/#/visit");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page).not.toHaveURL(/[?&]park=/);
      await page.selectOption("#parkingDestinationSelect", "van-andel-arena");
      await expect(page).toHaveURL(/#\/visit\/van-andel-arena/);
      await expect(page).not.toHaveURL(/[?&]park=/);
    });

    test("does not auto-pick a parking pin until a destination is chosen", async ({
      page,
    }) => {
      await page.goto("/#/visit");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await expect(page.locator("#parkingDestinationSelect")).toHaveValue("");
      const before = await page.evaluate(() =>
        globalThis.__getParkingEffectiveStartSpotIdForTest?.(),
      );
      expect(before).toBeUndefined();

      await page.selectOption("#parkingDestinationSelect", "van-andel-arena");
      await expect(page).toHaveURL(/#\/visit\/van-andel-arena/);
      await expect(page).not.toHaveURL(/[?&]park=/);

      await expect
        .poll(
          async () =>
            page.evaluate(() =>
              globalThis.__getParkingEffectiveStartSpotIdForTest?.(),
            ),
          { timeout: 10000 },
        )
        .toMatch(
          /^(public-garage|public-lot|private-garage|private-lot|ellis-garage|ellis-lot):/,
        );
    });

    test("category filter omits park=; effective pick matches enabled categories", async ({
      page,
    }) => {
      await page.goto("/#/visit/van-andel-arena?walk=0.5");
      await waitForParkingData(page);
      await waitForParkingLeafletMap(page);
      await page
        .locator('#parkingFilterBar [data-parking-category="private-lot"]')
        .click();
      await expect(page).toHaveURL(/[?&]location=/);
      await expect(page).not.toHaveURL(/[?&]park=/);

      const { pickCategory, locationCats } = await page.evaluate(() => {
        const eff = globalThis.__getParkingEffectiveStartSpotIdForTest?.();
        const h = window.location.hash;
        const qIdx = h.indexOf("?");
        const q =
          qIdx >= 0
            ? new URLSearchParams(h.slice(qIdx + 1))
            : new URLSearchParams();
        const loc = q.get("location") || "";
        const locationCats = loc
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const cat =
          typeof eff === "string"
            ? eff.includes(":")
              ? eff.slice(0, eff.indexOf(":"))
              : eff.split("~")[0]
            : "";
        return { pickCategory: cat, locationCats };
      });
      expect(pickCategory).toMatch(
        /^(public-garage|public-lot|private-garage|private-lot|ellis-garage|ellis-lot)$/,
      );
      expect(locationCats).not.toContain("private-lot");
      const pickBucket =
        pickCategory === "ellis-garage"
          ? "private-garage"
          : pickCategory === "ellis-lot"
            ? "private-lot"
            : pickCategory;
      expect(locationCats).toContain(pickBucket);
    });
  });

  test("parking circles paint in overlap order (purple above orange)", async ({
    page,
  }) => {
    await page.goto("/#/visit");
    await waitForParkingData(page);
    await waitForParkingLeafletMap(page);

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            /** Same bottom→top order as `PARKING_CATEGORY_PAINT_ORDER` in `src/visit/visit.mjs`. */
            const PAINT_ORDER_BOTTOM_TO_TOP = [
              "private-lot",
              "ellis-lot",
              "public-lot",
              "private-garage",
              "ellis-garage",
              "public-garage",
            ];
            const rank = (k) => PAINT_ORDER_BOTTOM_TO_TOP.indexOf(k);
            const g = globalThis.__parkingSpotsLayerForTest;
            if (!g) return { ok: false, error: "no parking spots layer" };

            const rows = [];
            g.eachLayer((group) => {
              if (!group?.eachLayer) return;
              group.eachLayer((m) => {
                const k = m.options?.parkingCategoryKey;
                if (
                  !k ||
                  m.options?.parkingSpotPopupLayer ||
                  typeof m.getElement !== "function"
                )
                  return;
                const el = m.getElement();
                if (!el) return;
                rows.push({ k, el });
              });
            });
            if (rows.length < 2) return { ok: false, error: "too few markers" };

            const svg = rows[0].el.ownerSVGElement;
            if (!svg) return { ok: false, error: "no svg" };
            const paintOrder = Array.from(svg.querySelectorAll("circle, path"));
            const idx = (el) => paintOrder.indexOf(el);

            const ordered = rows.filter((r) => idx(r.el) >= 0);
            if (ordered.length < 2)
              return { ok: false, error: "markers not in svg" };

            ordered.sort((a, b) => idx(a.el) - idx(b.el));

            for (let i = 1; i < ordered.length; i++) {
              const r0 = rank(ordered[i - 1].k);
              const r1 = rank(ordered[i].k);
              if (r0 === -1 || r1 === -1)
                return {
                  ok: false,
                  error: "unknown category",
                  pair: [ordered[i - 1].k, ordered[i].k],
                };
              if (r1 < r0)
                return {
                  ok: false,
                  error: "paint order breaks PARKING_CATEGORY_PAINT_ORDER",
                  pair: [ordered[i - 1].k, ordered[i].k],
                };
            }
            return { ok: true, count: ordered.length };
          }),
        { timeout: 15_000 },
      )
      .toMatchObject({ ok: true });
  });
});

/**
 * Path to the static app shell before the hash (pair with `use.baseURL` in playwright.config.js).
 * Example: `"/"` → `http://localhost:8080/#/visit`.
 */
const DEFAULT_APP_PAGE = "/";

async function closeParkingMapPopups(page) {
  await page.evaluate(() => {
    const map = globalThis.__parkingMapForTest;
    if (map && typeof map.closePopup === "function") map.closePopup();
  });
}

/** Opens popup on a green suggestion or committed pick marker at `spotId`. */
async function openParkingMarkerPopupForSpot(page, spotId) {
  await closeParkingMapPopups(page);
  const colon = spotId.indexOf(":");
  if (colon <= 0) throw new Error(`invalid spotId for popup: ${spotId}`);
  const rest = spotId.slice(colon + 1);
  const comma = rest.indexOf(",");
  if (comma <= 0) throw new Error(`invalid spotId for popup: ${spotId}`);
  const lat = Number(rest.slice(0, comma));
  const lng = Number(rest.slice(comma + 1));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(`invalid spotId for popup: ${spotId}`);
  }
  const wantLat = lat.toFixed(6);
  const wantLng = lng.toFixed(6);
  const opened = await page.evaluate(
    ({ wantLat, wantLng }) => {
      const map = globalThis.__parkingMapForTest;
      const L = globalThis.L;
      if (!map || !L) return false;
      let marker = null;
      function visit(layer) {
        if (marker || !layer) return;
        if (
          layer instanceof L.Marker &&
          typeof layer.getLatLng === "function"
        ) {
          const ll = layer.getLatLng();
          if (ll.lat.toFixed(6) === wantLat && ll.lng.toFixed(6) === wantLng) {
            marker = layer;
            return;
          }
        }
        if (typeof layer.eachLayer === "function") layer.eachLayer(visit);
      }
      map.eachLayer(visit);
      if (marker && typeof marker.openPopup === "function") {
        marker.openPopup();
        return true;
      }
      return false;
    },
    { wantLat, wantLng },
  );
  expect(opened).toBe(true);
}

/** Clicks **Plan to park here** on the ★ **best** muted-green suggestion (same as user commit). */
async function commitBestParkingSuggestion(page) {
  await page.waitForFunction(
    () => {
      const id = globalThis.__chooseBestParkingStartSpotIdForTest?.();
      return typeof id === "string" && id.length > 0;
    },
    { timeout: 15_000 },
  );
  const bestId = await page.evaluate(
    () => globalThis.__chooseBestParkingStartSpotIdForTest?.() ?? "",
  );
  expect(bestId).toBeTruthy();
  await openParkingMarkerPopupForSpot(page, bestId);
  const popup = page.locator(".leaflet-popup").last();
  const btn = popup.locator("[data-parking-start-btn]");
  await expect(btn).toBeVisible({ timeout: 5000 });
  await expect(popup.locator("[data-parking-start-btn-label]")).toHaveText(
    "Plan to park here",
  );
  await btn.click();
  await expect(page).toHaveURL(/[?&]park=/);
  await page.waitForFunction(
    () => {
      const body = document.querySelector("#parkingRouteInstructionsBody");
      return (
        body != null &&
        !String(body.textContent || "").includes("isn't on the map")
      );
    },
    { timeout: 10_000 },
  );
  await closeParkingMapPopups(page);
}

/**
 * `#/visit` layout snapshots: **`{device}-{n}-{variant}.png`** (e.g. **`desktop-1-blank.png`**).
 * Hash paths are under `${DEFAULT_APP_PAGE}#/…`.
 */
const PARKING_SNAPSHOT_CASES = [
  { n: "1", variant: "blank", hashPath: "visit" },
  {
    n: "2",
    variant: "finish",
    hashPath: "visit/acrisure-amphitheater?walk=0.5",
  },
  {
    n: "3",
    variant: "start",
    hashPath: "visit/acrisure-amphitheater?walk=0.5",
    commitBestSuggestion: true,
  },
];

const PARKING_SNAPSHOT_VIEWPORTS = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 834, height: 1112 },
  { name: "desktop", width: 1440, height: 900 },
];

/** Fixed layout captures for `#/visit` via Playwright snapshot compare (`snapshotPathTemplate` in playwright.config.js). */
async function assertParkingViewportScreenshot(
  page,
  { hashPath, snapshotName, width, height, commitBestSuggestion },
) {
  await page.setViewportSize({ width, height });
  await page.goto(`${DEFAULT_APP_PAGE}#/${hashPath}`);
  await page.waitForFunction(() => typeof globalThis.L !== "undefined");
  await page.waitForFunction(
    () =>
      Array.isArray(window.appData?.parking?.garages) &&
      window.appData.parking.garages.length > 0,
  );
  await page.waitForFunction(
    () => typeof globalThis.__parkingMapForTest?.getZoom === "function",
    { timeout: 15_000 },
  );
  await expect(page.locator("#parkingView")).toBeVisible();
  await expect(page.locator("#parkingMapChrome")).toBeVisible();
  if (commitBestSuggestion) {
    await commitBestParkingSuggestion(page);
  }
  await page.evaluate(() => globalThis.__parkingMapForTest?.invalidateSize?.());
  await new Promise((r) => setTimeout(r, 400));

  /** Stable pixels: infinite SVG dash animations ignore Playwright’s “disable” timing; freeze everything. */
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    `,
  });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );

  await expect(page).toHaveScreenshot(`${snapshotName}.png`, {
    fullPage: true,
    timeout: 20_000,
    /**
     * OSM tiles jitter a little; animations are frozen above. Keep this **low enough** that small
     * UI changes (e.g. route badge colors) fail compare and refresh baselines — **2500** was large
     * enough that a wait-chip recolor could stay under the cap and never update PNGs.
     */
    maxDiffPixels: 900,
  });
}

test.describe(
  "@snapshot Parking layout viewports",
  { tag: "@snapshot" },
  () => {
    /** Avoid hammering `live-server` / data fetches — parallel runs caused flaky loads and unstable tiles. */
    test.describe.configure({ mode: "serial", timeout: 45_000 });

    for (const {
      n,
      variant,
      hashPath,
      commitBestSuggestion,
    } of PARKING_SNAPSHOT_CASES) {
      test.describe(`${n}-${variant}`, () => {
        for (const {
          name: device,
          width,
          height,
        } of PARKING_SNAPSHOT_VIEWPORTS) {
          test(`${device}`, { tag: "@snapshot" }, async ({ page }) => {
            await assertParkingViewportScreenshot(page, {
              hashPath,
              snapshotName: `${device}-${n}-${variant}`,
              width,
              height,
              commitBestSuggestion: commitBestSuggestion === true,
            });
          });
        }
      });
    }
  },
);
