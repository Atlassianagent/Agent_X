import React from 'react';
import { Box, Inline, Stack, Text, xcss } from '@forge/react';
import { calendarDate, handoffWeek } from './display.js';

const cell = { flexGrow: 1, width: '0px', minWidth: '0px', borderRadius: 'radius.medium' };
const plain = xcss({ ...cell, backgroundColor: 'color.background.neutral' });
const blocked = xcss({ ...cell, backgroundColor: 'color.background.warning' });
const proposed = xcss({ ...cell, backgroundColor: 'color.background.brand.bold' });
const current = xcss({ ...cell, backgroundColor: 'color.background.neutral.bold' });
const dot = { width: '8px', height: '8px', borderRadius: 'radius.full' };
const keys = [
  xcss({ ...dot, backgroundColor: 'color.background.brand.bold' }),
  xcss({ ...dot, backgroundColor: 'color.background.warning.bold' }),
  xcss({ ...dot, backgroundColor: 'color.background.neutral.bold' }),
];

export function Timeline({ data, choices, selected }) {
  const days = handoffWeek(data, choices);
  if (!days.length) return null;
  return (
    <Stack space="space.100">
      <Inline space="space.050">
        {days.map(({ iso, day, weekday, blocked: deadline }) => {
          const style =
            iso === selected.date
              ? proposed
              : iso === data.dueDate
                ? current
                : deadline
                  ? blocked
                  : plain;
          const color =
            style === proposed || style === current
              ? 'color.text.inverse'
              : deadline
                ? 'color.text.warning'
                : 'color.text.subtle';
          return (
            <Box key={iso} xcss={style} paddingBlock="space.100">
              <Stack alignInline="center">
                <Text size="small" color={color}>
                  {weekday}
                </Text>
                <Text weight="bold" color={color}>
                  {day}
                </Text>
              </Stack>
            </Box>
          );
        })}
      </Inline>
      <Inline space="space.200" shouldWrap alignBlock="center">
        {[
          'Proposed · ' + calendarDate(selected.date),
          'Blocked deadlines',
          'Current · ' + calendarDate(data.dueDate),
        ].map((label, i) => (
          <Inline key={label} space="space.075" alignBlock="center">
            <Box xcss={keys[i]} />
            <Text size="small" color="color.text.subtle">
              {label}
            </Text>
          </Inline>
        ))}
      </Inline>
    </Stack>
  );
}
