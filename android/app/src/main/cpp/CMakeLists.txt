cmake_minimum_required(VERSION 3.22.1)
project("lumiledger_core" LANGUAGES CXX)

add_library(
    lumiledger_core
    SHARED
    ledger_engine.cpp
    jni_bridge.cpp
)

target_include_directories(lumiledger_core PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})
target_compile_features(lumiledger_core PRIVATE cxx_std_17)

find_library(log-lib log)
target_link_libraries(lumiledger_core ${log-lib})
