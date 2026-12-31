import {openUrl} from '@tauri-apps/plugin-opener';
import {forwardRef} from 'react';

import {HYS_RELEASES} from '../../store/constants/updater';
import type {NotificationsProps} from '../../types/hyper';
import {decorate} from '../../plugins/decorators';

import Notification_ from './notification';

const Notification = decorate(Notification_, 'Notification');

const Notifications = forwardRef<HTMLDivElement, NotificationsProps>((props, ref) => {
  return (
    <div className="notifications_view" ref={ref}>
      {props.customChildrenBefore}
      {props.fontShowing && (
        <Notification
          key="font"
          backgroundColor="rgba(255, 255, 255, .2)"
          text={`${props.fontSize}px`}
          userDismissable={false}
          onDismiss={props.onDismissFont}
          dismissAfter={1000}
        />
      )}

      {props.resizeShowing && (
        <Notification
          key="resize"
          backgroundColor="rgba(255, 255, 255, .2)"
          text={`${props.cols}x${props.rows}`}
          userDismissable={false}
          onDismiss={props.onDismissResize}
          dismissAfter={1000}
        />
      )}

      {props.messageShowing && (
        <Notification
          key="message"
          backgroundColor="#FE354E"
          color="#fff"
          text={props.messageText}
          onDismiss={props.onDismissMessage}
          userDismissable={props.messageDismissable}
        >
          {props.messageURL ? (
            <>
              {props.messageText} (
              <a
                style={{color: '#fff'}}
                onClick={(ev) => {
                  void openUrl(ev.currentTarget.href);
                  ev.preventDefault();
                }}
                href={props.messageURL}
              >
                more
              </a>
              )
            </>
          ) : null}
        </Notification>
      )}

      {props.updateShowing && (
        <Notification
          key="update"
          backgroundColor="#18E179"
          color="#000"
          text={`Hys ${props.updateVersion} available`}
          onDismiss={props.onDismissUpdate}
          userDismissable
        >
          Hys <b>{props.updateVersion}</b> available.
          {props.updateNote && ` ${props.updateNote.trim()}`}{' '}
          <a
            style={{color: '#000', textDecoration: 'underline'}}
            href={HYS_RELEASES}
            onClick={event => {
              event.preventDefault();
              void openUrl(HYS_RELEASES);
            }}
          >
            View releases
          </a>
        </Notification>
      )}
      {props.customChildren}

      <style>{`
        .notifications_view {
          position: fixed;
          bottom: 20px;
          right: 20px;
        }
      `}</style>
    </div>
  );
});

Notifications.displayName = 'Notifications';

export default Notifications;
