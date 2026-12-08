import { h, icon } from '../../core/dom.js';
import { money } from '../../core/fmt.js';
import { cashThisSeason } from '../../game/negotiation.js';

export function approachButton(app, player, price, {compact=false, beforeOpen} = {}) {
  const g = app.game, budget = g.myClubState().budget;
  const years = [1,2,3,4].find(instalments=>cashThisSeason({fee:price,instalments})<=budget);
  const open = !!g.transferWindow(), financed = price>budget;
  const label = compact ? 'Buy' : financed ? 'Negotiate instalments' : 'Approach to Buy';
  const title = !open ? 'Transfer window closed' : financed ? 'Expected fee '+money(price)+' · budget '+money(budget) : label;
  return h(compact?'button.btn.sm.pri':'button.btn.pri',{
    disabled:!open || !years || (compact && financed), title,
    onclick:e=>{
      e.stopPropagation();
      beforeOpen?.();
      app.negotiatingId=player.id;
      if (financed) app.negDraft={id:player.id,fee:price,addOns:0,sellOn:0,instalments:years};
      app.go('negotiate');
    },
  }, compact ? null : icon('transfer'),label);
}
