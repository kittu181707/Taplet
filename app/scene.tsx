import { Component, createRef } from "react";

type KeyProps = {
  searching: boolean;
  ready: boolean;
  populated: boolean;
  listening: boolean;
  onPress: () => void;
};

// React changes the layout as the launcher becomes a search. Measure once on
// each side of that change so even the stacked mobile layout travels smoothly.
export class ReturnKey extends Component<KeyProps> {
  private stage = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(previous: KeyProps) {
    if (
      previous.searching === this.props.searching ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return null;
    return this.stage.current?.getBoundingClientRect() ?? null;
  }

  componentDidUpdate(_prev: KeyProps, _state: unknown, before: DOMRect | null) {
    const node = this.stage.current;
    if (!node || !before?.width) return;
    node.getAnimations().forEach((animation) => animation.cancel());
    const after = node.getBoundingClientRect();
    if (!after.width) return;
    const x = before.left - after.left + (before.width - after.width) / 2;
    const y = before.top - after.top + (before.height - after.height) / 2;
    node.animate(
      [
        {
          transform: `translate(${x}px, ${y}px) scale(${before.width / after.width})`,
        },
        { transform: "none" },
      ],
      { duration: 620, easing: "cubic-bezier(.2,.78,.2,1)" },
    );
  }

  render() {
    const { searching, ready, populated, listening, onPress } = this.props;
    const action = populated ? "Find tools" : "Describe a task";
    return (
      <div
        ref={this.stage}
        className="key-stage"
        data-state={
          searching
            ? "search"
            : listening
              ? "listen"
              : populated
                ? "ready"
                : "idle"
        }
      >
        <button
          type="button"
          className="return-key"
          disabled={searching || !ready || listening}
          onClick={onPress}
          aria-label={searching ? "Searching" : action}
          title={searching || listening ? undefined : action}
        >
          <span className="key-stack" aria-hidden="true">
            <span className="switch-base" />
            <span className="switch-light" />
            <span className="switch-cap" />
          </span>
        </button>
      </div>
    );
  }
}
