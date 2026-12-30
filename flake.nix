{
  description = "Custom uBlock Origin scriptlets and Home Manager settings";

  outputs = { self }: {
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
                        userResourcesLocation = lib.mkDefault (
                          if self ? rev then
                            "https://raw.githubusercontent.com/JakeHPark/ublock-utils/${self.rev}/ublock-utils.js"
                          else
                            throw "ublock-utils requires a committed Git flake input. For a local checkout, set the Firefox profile's uBlock Origin userResourcesLocation explicitly."
                        );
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
