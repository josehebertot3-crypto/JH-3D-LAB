import * as React from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement> & {
        src: string;
        alt?: string;
        'auto-rotate'?: boolean | string;
        'camera-controls'?: boolean | string;
        'shadow-intensity'?: string | number;
        exposure?: string | number;
        'environment-image'?: string;
        poster?: string;
        loading?: string;
        id?: string;
        style?: React.CSSProperties;
      }, HTMLElement>;
    }
  }
}
