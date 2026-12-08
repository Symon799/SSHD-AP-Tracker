import { Arrow } from '@radix-ui/react-arrow';
import * as RadixTooltip from '@radix-ui/react-tooltip';
import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react';
import styles from './Tooltip.module.css';

export default function Tooltip({
    content,
    children,
    placement,
    disabled,
    delay = 0,
    forceOpen,
    control = false,
}: {
    content: React.ReactNode;
    children: React.ReactElement;
    placement?: 'bottom' | 'top';
    disabled?: boolean;
    delay?: number;
    forceOpen?: boolean;
    control?: boolean;
}) {
    if (disabled) {
        return children;
    }
    return (
        // eslint-disable-next-line @eslint-react/no-context-provider
        <RadixTooltip.Provider delayDuration={delay} disableHoverableContent>
            <RadixTooltip.Root open={forceOpen}>
                <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
                <RadixTooltip.Portal>
                    <RadixTooltip.Content
                        hideWhenDetached={!forceOpen}
                        className={
                            control
                                ? `${styles.tooltip} ${styles.control}`
                                : styles.tooltip
                        }
                        side={placement}
                        onContextMenu={(e) => e.preventDefault()}
                    >
                        {content}
                        <RadixTooltip.Arrow className={styles.arrow} />
                    </RadixTooltip.Content>
                </RadixTooltip.Portal>
            </RadixTooltip.Root>
        </RadixTooltip.Provider>
    );
}

export function ControlTooltip({
    content,
    children,
    disabled,
    placement = 'bottom',
}: {
    content: ReactNode;
    children: ReactElement;
    disabled?: boolean;
    placement?: 'bottom' | 'top';
}) {
    return (
        <Tooltip
            content={content}
            delay={350}
            placement={placement}
            disabled={disabled}
            control
        >
            {children}
        </Tooltip>
    );
}

export function TooltipButton({
    tooltip,
    tooltipPlacement,
    ...button
}: Omit<ComponentPropsWithRef<'button'>, 'type'> & {
    type?: 'button';
    tooltip: string;
    tooltipPlacement?: 'bottom' | 'top';
}) {
    return (
        <ControlTooltip
            content={tooltip}
            disabled={button.disabled}
            placement={tooltipPlacement}
        >
            <button aria-label={tooltip} {...button} type="button" />
        </ControlTooltip>
    );
}

export function FakeTooltip({ content }: { content: React.ReactNode }) {
    return (
        <div className={styles.fakeTooltipWrapper}>
            <div className={styles.tooltip}>{content}</div>
            <Arrow className={styles.arrow} />
        </div>
    );
}
