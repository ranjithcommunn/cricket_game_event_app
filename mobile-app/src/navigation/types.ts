import { TypeKey } from '../config/types';

export type AuthStackParamList = {
  Login: undefined;
};

export type HomeStackParamList = {
  Home: undefined;
  TypeUrlList: { type: TypeKey; label: string };
  WebViewScreen: { type: TypeKey; url: string };
};

export type UserTabParamList = {
  HomeStack: undefined;
  SettingsTab: undefined;
  // Optional: opening this tab from a Type's URL list carries the Type
  // across, so the picker lands on it instead of defaulting to the first.
  AddUrlTab: { type: TypeKey } | undefined;
};

export type SuperAdminTabParamList = {
  UsersTab: undefined;
  ActivityTab: undefined;
};
