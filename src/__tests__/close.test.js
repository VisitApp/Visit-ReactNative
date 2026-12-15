import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { WebView } from 'react-native-webview';
import AndroidSdk from '../index.android';
import IosSdk from '../index.ios';

jest.mock('react-native-permissions', () => ({
  check: jest.fn(),
  request: jest.fn(),
  openSettings: jest.fn(),
  PERMISSIONS: {
    ANDROID: {
      ACCESS_FINE_LOCATION: 'android.permission.ACCESS_FINE_LOCATION',
    },
  },
  RESULTS: { DENIED: 'denied', GRANTED: 'granted', BLOCKED: 'blocked' },
}));

jest.mock('react-native-webview', () => {
  const MockReact = require('react');
  const MockWebView = MockReact.forwardRef(function MockWebView() {
    return null;
  });
  return { __esModule: true, default: MockWebView, WebView: MockWebView };
});

jest.mock('../components/VideoCallComponent', () => {
  const MockReact = require('react');
  return MockReact.forwardRef(function MockVideoCall() {
    return null;
  });
});

describe.each([
  ['Android', AndroidSdk],
  ['iOS', IosSdk],
])('%s close bridge', (_platform, Component) => {
  let renderer;

  const render = (props = {}) => {
    act(() => {
      renderer = TestRenderer.create(
        <Component ssoLink="https://example.com/" {...props} />
      );
    });
  };

  const send = (data) => {
    act(() => {
      renderer.root.findByType(WebView).props.onMessage({
        nativeEvent: { data },
      });
    });
  };

  afterEach(() => {
    if (renderer) {
      act(() => renderer.unmount());
      renderer = undefined;
    }
    jest.restoreAllMocks();
  });

  it('lets the host dismiss its screen on CLOSE_SDK_VIEW', () => {
    const onEvent = jest.fn();
    const onRequestClose = jest.fn();

    function Host() {
      const [visible, setVisible] = React.useState(true);
      return visible ? (
        <Component
          ssoLink="https://example.com/"
          onEvent={onEvent}
          onRequestClose={() => {
            onRequestClose();
            setVisible(false);
          }}
        />
      ) : null;
    }

    act(() => {
      renderer = TestRenderer.create(<Host />);
    });
    send(JSON.stringify({ method: 'CLOSE_SDK_VIEW' }));

    expect(onRequestClose).toHaveBeenCalledTimes(1);
    expect(onEvent).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType(Component)).toHaveLength(0);
  });

  it('ignores a close request without a callback when logging is disabled', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    render();

    expect(() =>
      send(JSON.stringify({ method: 'CLOSE_SDK_VIEW' }))
    ).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType(WebView)).toHaveLength(1);
  });

  it('warns safely when the callback is missing and logging is enabled', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    render({ isLoggingEnabled: true });

    send(JSON.stringify({ method: 'CLOSE_SDK_VIEW' }));

    expect(warn).toHaveBeenCalledWith(
      'CLOSE_SDK_VIEW received but onRequestClose is not set.'
    );
  });

  it('preserves CLOSE_VIEW and forwards existing host events', () => {
    const onRequestClose = jest.fn();
    const onEvent = jest.fn();
    render({ onRequestClose, onEvent });

    send(JSON.stringify({ method: 'CLOSE_VIEW' }));
    send(
      JSON.stringify({
        method: 'sendEventToHost',
        eventName: 'INITIATE_PAYMENT',
        reference: 'test-reference',
      })
    );

    expect(onRequestClose).not.toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith('INITIATE_PAYMENT', {
      reference: 'test-reference',
    });
  });

  it.each(['invalid-json', 'null', '{}', '{"method":null}'])(
    'ignores malformed or missing message fields: %s',
    (data) => {
      const onRequestClose = jest.fn();
      const onEvent = jest.fn();
      render({ onRequestClose, onEvent });

      expect(() => send(data)).not.toThrow();
      expect(onRequestClose).not.toHaveBeenCalled();
      expect(onEvent).not.toHaveBeenCalled();
    }
  );
});
