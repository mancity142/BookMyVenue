from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import User, OwnerProfile


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    list_display = ("email", "username", "role", "is_active", "is_staff")
    list_filter = ("role", "is_active")
    fieldsets = UserAdmin.fieldsets + (("Role", {"fields": ("role", "auth_provider")}),)


@admin.register(OwnerProfile)
class OwnerProfileAdmin(admin.ModelAdmin):
    list_display = ("business_name", "user", "payout_enabled")
