package com.cpt202.appointment_system.Controllers;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.ui.Model;
import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Models.User;
import com.cpt202.appointment_system.Repositories.UserRepo;
import com.cpt202.appointment_system.Services.LoginService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import javax.servlet.http.HttpSession;
import javax.websocket.Session;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
@Controller
@RequestMapping("/appointment-system")
public class 接口Personal {

    @Autowired private com.cpt202.appointment_system.Services.SessionService sessions;

    @GetMapping("/profile")
    public String showUserProfile(HttpSession session, Model model) {
        model.addAttribute("username", sessions.user(session).getUsername());
        // 返回个人主页模板
        return "Signup_profile";
    }
    
}
