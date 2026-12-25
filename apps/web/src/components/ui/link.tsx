import * as React from "react";
import { Link as RouterLink, LinkProps } from "react-router-dom";

export function Link(props: React.PropsWithChildren<LinkProps>): React.ReactElement | null {
  const { children, ...rest } = props;
  return React.createElement(
    RouterLink as unknown as React.ComponentType<LinkProps>,
    rest,
    children
  );
}

export default Link;
