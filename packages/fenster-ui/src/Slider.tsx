import { type ReactNode } from 'react';
import {
  Slider as RACSlider,
  SliderOutput,
  SliderThumb,
  SliderTrack,
  type SliderProps as RACSliderProps,
} from 'react-aria-components';
import { FieldLabel } from './Field';
import { useIsDisabled } from './disabled';
import { withClass } from './utils';

export interface SliderProps extends Omit<RACSliderProps<number>, 'children'> {
  label: ReactNode;
  /** Keeps the label for screen readers but doesn't show it. */
  hideLabel?: boolean;
  /** Hide the value next to the track. */
  hideValue?: boolean;
}

/** A labelled slider. */
export function Slider({ label, hideLabel, hideValue, className, isDisabled, ...props }: SliderProps) {
  return (
    <RACSlider {...props} isDisabled={useIsDisabled(isDisabled)} className={withClass('fui-field fui-slider', className)}>
      <FieldLabel label={label} hidden={hideLabel} />
      <div className="fui-slider-row">
        <SliderTrack className="fui-slider-track">
          {({ state }) => (
            <>
              <div className="fui-slider-fill" style={{ width: `${state.getThumbPercent(0) * 100}%` }} />
              <SliderThumb className="fui-slider-thumb" />
            </>
          )}
        </SliderTrack>
        {!hideValue && <SliderOutput className="fui-slider-output fui-mono" />}
      </div>
    </RACSlider>
  );
}
