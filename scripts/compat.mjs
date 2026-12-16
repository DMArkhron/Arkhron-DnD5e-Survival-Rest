export function effectData({ changes = [], seconds, ...data }) {
  if (game.release.generation >= 14) {
    return {
      ...data,
      system: {changes},
      ...(seconds === undefined ? {} : {duration:{value:seconds,units:"seconds"}})
    };
  }

  const {ADD,MULTIPLY} = CONST.ACTIVE_EFFECT_MODES;
  const modes = {add:ADD,multiply:MULTIPLY};
  return {
    ...data,
    changes:changes.map(({type,...change})=>({...change,mode:modes[type]})),
    ...(seconds === undefined ? {} : {duration:{seconds}})
  };
}
