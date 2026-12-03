    case "pl-send": {
      const F = plFigures(); if (!F.kind || UI.plBusy) return;
      const missing = F.rows.filter(x => x.req && plVal(x) === undefined).map(x => x.l);
      if (missing.length) { toast("Fill in " + missing.join(" and ") + " first."); return; }
      const id = UI.wpId; UI.plBusy = true; schedule();
      window.WP.sendToPlanner(id, plBody(F)).then(r => { toast(r && r.duplicate ? "These figures were already sent to Tax Plans." : "Sent to Tax Plans: they become this client's Baseline."); Object.keys(UI.drafts).filter(k => /^pl-/.test(k)).forEach(k => delete UI.drafts[k]); })
        .catch(e => toast((e && e.message) || "Couldn't send it to the planner."))
        .finally(() => { UI.plBusy = false; schedule(); });
      return;
    }
