// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
export type Ending = 'guardian' | 'survivor' | 'fallen';

export interface EndingInfo { id: Ending; title: string; epilogue: string; line: string }

export const ENDINGS: Record<Ending, EndingInfo> = {
  guardian: {
    id: 'guardian', title: 'The Guardian',
    epilogue: 'Dawn finds the Manor whole. Every candle burns, every window glows, and the last mask is a mask and nothing more. The doors stay closed against the dark, and open for the people who deserved it.',
    line: 'The house will remember how carefully you listened.',
  },
  survivor: {
    id: 'survivor', title: 'The Survivor',
    epilogue: 'The Manor stands, scarred. Some candles are guttering and a cold draught lingers in the halls. It is still yours, and it will remember where the dark slipped in.',
    line: 'The house will not forget, and nor should you.',
  },
  fallen: {
    id: 'fallen', title: 'The Fallen Manor',
    epilogue: 'The last candle dies. The windows go black and the doors swing open on their own. Dawn will find the Manor empty of everything it was. Tomorrow night the knocking begins again.',
    line: 'The house is patient. It will let you try again.',
  },
};

export const ENDING_NOTE = 'A story ending for this game, not a measure of anyone\'s real-world security skill.';
