cmake_minimum_required(VERSION 3.18)
project(maia CXX)

# A separate program the app starts, not a library: Maia-3 is AGPL, so it is never loaded into
# the app's own process. Android only installs and runs lib*.so files, hence the name.
add_executable(maia maia.cpp)
target_compile_features(maia PRIVATE cxx_std_17)
# Optimised in debug builds too, where a move would otherwise take many seconds
target_compile_options(maia PRIVATE -O3 -ffast-math -fno-finite-math-only)
set_target_properties(maia PROPERTIES
    PREFIX "lib"
    SUFFIX ".so"
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_LIBRARY_OUTPUT_DIRECTORY}")
# Google Play requires 16 KB page support; NDK r27 links at 4 KB by default
target_link_options(maia PRIVATE
    "-Wl,-z,max-page-size=16384"
    "-Wl,-z,common-page-size=16384")
