{
  description = "Custom uBlock Origin scriptlets and Home Manager settings";

  outputs = _: {
    homeModules.default =
      { config, lib, ... }:
      let
        cfg = config.ublock-utils;
      in
      {
        options = {
          ublock-utils = {
            enable = lib.mkEnableOption "uBlock Origin settings for ublock-utils";

            forceImmediateUpdate = lib.mkOption {
              type = lib.types.bool;
              default = true;
              description = "Set uBlock Origin's asset-fetch period, startup update delay, and update period to 1.";
            };
          };

          # Extend existing profiles without creating a profile or selecting a name.
          programs.firefox.profiles = lib.mkOption {
            type = lib.types.attrsOf (
              lib.types.submodule {
                config = lib.mkIf cfg.enable {
                  extensions.settings."uBlock0@raymondhill.net" = {
                    force = lib.mkDefault true;

                    settings = {
                      advancedUserEnabled = lib.mkDefault true;

                      hiddenSettings = {
                        userResourcesLocation = lib.mkDefault "https://raw.githubusercontent.com/JakeHPark/ublock-utils/main/ublock-utils.js";
                      }
                      // lib.optionalAttrs cfg.forceImmediateUpdate {
                        autoUpdateAssetFetchPeriod = lib.mkDefault 1;
                        autoUpdateDelayAfterLaunch = lib.mkDefault 1;
                        autoUpdatePeriod = lib.mkDefault 1;
                      };
                    };
                  };
                };
              }
            );
          };
        };
      };
  };
}
