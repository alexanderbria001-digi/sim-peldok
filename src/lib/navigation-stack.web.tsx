import type { ComponentProps } from 'react';
import { Stack as ExpoRouterStack } from 'expo-router/js-stack';
import type { StackNavigationOptions } from 'expo-router/js-stack';

type StackProps = ComponentProps<typeof ExpoRouterStack>;
type ScreenOptionsCallback = Exclude<NonNullable<StackProps['screenOptions']>, StackNavigationOptions>;

export function Stack(props: StackProps) {
  const screenOptions = props.screenOptions;
  const mergedScreenOptions = typeof screenOptions === 'function'
    ? (args: Parameters<ScreenOptionsCallback>[0]) => {
        const options = screenOptions(args);
        const { animationDuration, ...webOptions } = options as StackNavigationOptions & { animationDuration?: number };
        const transitionSpec = animationDuration && webOptions.animation !== 'none'
          ? {
              open: { animation: 'timing' as const, config: { duration: animationDuration } },
              close: { animation: 'timing' as const, config: { duration: animationDuration } },
            }
          : webOptions.transitionSpec;

        return { ...webOptions, transitionSpec, cardStyle: [webOptions.cardStyle, { flex: 1 }] };
      }
    : {
        ...screenOptions,
        cardStyle: [screenOptions?.cardStyle, { flex: 1 }],
      };

  return (
    <ExpoRouterStack
      {...props}
      screenOptions={mergedScreenOptions}
    />
  );
}
