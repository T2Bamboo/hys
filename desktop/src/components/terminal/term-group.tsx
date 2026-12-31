import React from 'react';

import {dispatch, useTerminal} from '../../store/configure-store';

import type {ITermGroup, HyperDispatch, TermGroupProps, TermGroupOwnProps} from '../../types/hyper';
import {resizeTermGroup} from '../../store/actions/term-groups';
import {decorate, getTermProps, getTermGroupProps} from '../../plugins/decorators';

import SplitPane_ from './split-pane';
import Term_ from './term';

const Term = decorate(Term_, 'Term');
const SplitPane = decorate(SplitPane_, 'SplitPane');

class TermGroup_ extends React.PureComponent<TermGroupProps> {
  private bound = new WeakMap<object, Map<string, unknown>>();
  term?: Term_ | null;

  bind<Args extends unknown[]>(fn: (uid: string, ...args: Args) => void, uid: string) {
    let map = this.bound.get(fn);
    if (!map) {
      map = new Map();
      this.bound.set(fn, map);
    }
    if (!map.has(uid)) map.set(uid, fn.bind(null, uid));
    return map.get(uid) as (...args: Args) => void;
  }

  renderSplit(groups: React.JSX.Element[]) {
    const [first, ...rest] = groups;
    if (rest.length === 0) {
      return first;
    }

    const direction = this.props.termGroup.direction!.toLowerCase() as 'horizontal' | 'vertical';
    return (
      <SplitPane
        direction={direction}
        sizes={this.props.termGroup.sizes}
        onResize={this.props.onTermGroupResize}
        borderColor={this.props.borderColor}
      >
        {groups}
      </SplitPane>
    );
  }

  onTermRef = (uid: string, term: Term_ | null) => {
    this.term = term;
    this.props.ref_(uid, term);
  };

  renderTerm(uid: string) {
    const session = this.props.sessions[uid];
    const termRef = this.props.terms[uid];
    const props = getTermProps(uid, this.props, {
      isTermActive: uid === this.props.activeSession,
      term: termRef ? termRef.term : null,
      fitAddon: termRef ? termRef.fitAddon : null,
      searchAddon: termRef ? termRef.searchAddon : null,
      scrollback: this.props.scrollback,
      backgroundColor: this.props.backgroundColor,
      foregroundColor: this.props.foregroundColor,
      colors: this.props.colors,
      cursorBlink: this.props.cursorBlink,
      cursorShape: this.props.cursorShape,
      cursorColor: this.props.cursorColor,
      cursorAccentColor: this.props.cursorAccentColor,
      fontSize: this.props.fontSize,
      fontFamily: this.props.fontFamily,
      uiFontFamily: this.props.uiFontFamily,
      fontSmoothing: this.props.fontSmoothing,
      fontWeight: this.props.fontWeight,
      fontWeightBold: this.props.fontWeightBold,
      lineHeight: this.props.lineHeight,
      letterSpacing: this.props.letterSpacing,
      modifierKeys: this.props.modifierKeys,
      padding: this.props.padding,
      cleared: session.cleared,
      search: session.search,
      cols: session.cols,
      rows: session.rows,
      copyOnSelect: this.props.copyOnSelect,
      bell: this.props.bell,
      bellSoundURL: this.props.bellSoundURL,
      bellSound: this.props.bellSound,
      onActive: this.bind(this.props.onActive, uid),
      onResize: this.bind(this.props.onResize, uid),
      onTitle: this.bind(this.props.onTitle, uid),
      onData: this.bind(this.props.onData, uid),
      onOpenSearch: this.bind(this.props.onOpenSearch, uid),
      onCloseSearch: this.bind(this.props.onCloseSearch, uid),
      onContextMenu: this.bind(this.props.onContextMenu, uid),
      borderColor: this.props.borderColor,
      selectionColor: this.props.selectionColor,
      quickEdit: this.props.quickEdit,
      webGLRenderer: this.props.webGLRenderer,
      webLinksActivationKey: this.props.webLinksActivationKey,
      macOptionSelectionMode: this.props.macOptionSelectionMode,
      disableLigatures: this.props.disableLigatures,
      screenReaderMode: this.props.screenReaderMode,
      windowsPty: this.props.windowsPty,
      imageSupport: this.props.imageSupport,
      uid
    });

    return <Term ref_={this.onTermRef} key={uid} {...props} />;
  }

  render() {
    const {childGroups, termGroup} = this.props;
    if (termGroup.sessionUid) {
      return this.renderTerm(termGroup.sessionUid);
    }

    const groups = childGroups.asMutable().map((child) => {
      const props = getTermGroupProps(
        child.uid,
        this.props.parentProps,
        Object.assign({}, this.props, {termGroup: child})
      );

      return <DecoratedTermGroup key={child.uid} {...props} />;
    });

    return this.renderSplit(groups);
  }
}

const mapDispatchToProps = (dispatch: HyperDispatch, ownProps: TermGroupOwnProps) => ({
  onTermGroupResize(splitSizes: number[]) {
    dispatch(resizeTermGroup(ownProps.termGroup.uid, splitSizes));
  }
});

function TermGroup(props: TermGroupOwnProps) {
  const children = useTerminal(state => state.termGroups.termGroups);
  const childGroups = props.termGroup.children.map(uid => children[uid]);
  return <TermGroup_ {...props} childGroups={childGroups} {...mapDispatchToProps(dispatch, props)} />;
}

const DecoratedTermGroup = decorate(TermGroup, 'TermGroup');

export default TermGroup;

export type TermGroupConnectedProps = {childGroups: import('seamless-immutable').Immutable<ITermGroup[]>} & ReturnType<typeof mapDispatchToProps>;
